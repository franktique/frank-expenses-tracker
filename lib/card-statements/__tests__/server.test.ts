/**
 * @jest-environment node
 */
const mockSql = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

import type { PeriodRow } from '@/lib/period-resolver';
import type { ParsedStatement } from '@/types/card-statements';
import { loadReconciliation, saveStatement } from '../server';
import { line, statement } from './factory';

type Call = { text: string; values: unknown[] };
const calls = (): Call[] =>
  mockSql.mock.calls.map(([strings, ...values]) => ({
    text: (strings as string[]).join('?').replace(/\s+/g, ' '),
    values,
  }));
const callWith = (part: string) => calls().find((c) => c.text.includes(part));
const answer = (handler: (text: string, values: unknown[]) => unknown[]) =>
  mockSql.mockImplementation((strings: string[], ...values: unknown[]) =>
    Promise.resolve(handler(strings.join('?').replace(/\s+/g, ' '), values))
  );

const period = {
  id: 'p1',
  name: 'Diciembre 2026',
  month: 11,
  year: 2026,
  is_open: true,
} as PeriodRow;
const CARD = {
  id: 'c1',
  bank_name: 'Nu',
  last_four_digits: '1111',
  is_active: true,
};
const parsed = (x: Partial<ParsedStatement> = {}): ParsedStatement =>
  statement([line()], x);
const row = (x: Record<string, unknown> = {}, data = parsed()) => ({
  id: 's1',
  credit_card_id: null,
  payment_category_id: null,
  payment_month: 11,
  payment_year: 2026,
  data,
  ...x,
});
const expenseRow = (x: Record<string, unknown> = {}) => ({
  id: 'g1',
  date: '2026-11-10',
  description: 'Panadería Aurora',
  store_name: null,
  amount: '50000.00',
  payment_method: 'credit',
  credit_card_id: 'c1',
  category_id: 'k1',
  pending: null,
  category: 'Mercado',
  period: 'Noviembre 2026',
  ...x,
});

interface Base {
  statements?: unknown[];
  previous?: unknown[];
  expenses?: unknown[];
  decisions?: unknown[];
  months?: unknown[];
}
const database = (b: Base) =>
  answer((text) => {
    if (text.includes('FROM credit_cards')) return [CARD];
    if (text.includes('COUNT(*)::int')) return b.months ?? [];
    if (text.includes('FROM card_statement_decisions'))
      return b.decisions ?? [];
    if (text.includes('SELECT data FROM card_statements'))
      return b.previous ?? [];
    if (text.includes('card_statement_fixes')) return [];
    if (text.includes('FROM card_statements')) return b.statements ?? [];
    if (text.includes('AS start')) return [{ start: '2026-01-01' }];
    if (text.includes('FROM budgets')) return [{ total: '300000' }];
    if (text.includes('SUM(amount)')) return [{ total: '120000' }];
    if (text.includes('FROM expenses e')) return b.expenses ?? [];
    throw new Error(`Consulta sin respuesta: ${text}`);
  });

beforeEach(() => mockSql.mockReset());

describe('guardar un extracto', () => {
  const saving = (x: { prior?: unknown; existing?: unknown } = {}) =>
    answer((text) => {
      if (text.includes('FROM credit_cards')) return [CARD];
      if (text.includes('payment_category_id IS NOT NULL'))
        return x.prior ? [x.prior] : [];
      if (text.includes('SELECT id, name FROM categories'))
        return [{ id: 'k7', name: 'Tarjeta Nu' }];
      if (text.includes('SELECT id FROM card_statements'))
        return x.existing ? [x.existing] : [];
      if (text.includes('INSERT INTO card_statements')) return [{ id: 's1' }];
      throw new Error(text);
    });

  it('lo asocia con su tarjeta, su categoría y el mes en que vence', async () => {
    saving();
    const data = parsed({ dueDate: '2027-01-09' });
    expect(await saveStatement(data)).toEqual({
      id: 's1',
      replaced: false,
      month: 0,
      year: 2027,
    });
    expect(callWith('INSERT INTO')?.values).toEqual([
      'nu',
      '1111',
      '2026-11-19',
      0,
      2027,
      'c1',
      'k7',
      JSON.stringify(data),
      false,
    ]);
  });

  it('la tarjeta confirmada por el dueño manda sobre la recordada', async () => {
    saving({ prior: { payment_category_id: 'k9', credit_card_id: 'c9' } });
    await saveStatement(parsed(), 'c5');
    const values = callWith('INSERT INTO')?.values;
    expect([values?.[5], values?.[6], values?.[8]]).toEqual(['c5', 'k9', true]);
  });

  it('recuerda la tarjeta y la categoría que elegiste el mes pasado', async () => {
    saving({ prior: { payment_category_id: 'k9', credit_card_id: 'c9' } });
    await saveStatement(parsed());
    expect(callWith('INSERT INTO')?.values.slice(5, 7)).toEqual(['c9', 'k9']);
  });

  it('subirlo otra vez lo reemplaza sin pisar lo que elegiste', async () => {
    saving({ existing: { id: 's1' } });
    expect((await saveStatement(parsed())).replaced).toBe(true);
    const { text } = callWith('INSERT INTO')!;
    expect(text).toContain('ON CONFLICT (bank, last_four_digits, cutoff_date)');
    expect(text).toContain('COALESCE(card_statements.credit_card_id');
    expect(text).toContain('COALESCE(card_statements.payment_category_id');
  });
});

describe('cargar la conciliación', () => {
  it('sin período no busca gastos', async () => {
    database({ months: [{ payment_month: 11, payment_year: 2026, count: 2 }] });
    const r = await loadReconciliation(null);
    expect(r).toMatchObject({
      period: null,
      statements: [],
      otherMonths: [{ month: 11, year: 2026, count: 2 }],
    });
    expect(callWith('FROM expenses')).toBeUndefined();
  });

  it('no ofrece el mes que ya se está viendo', async () => {
    database({
      months: [
        { payment_month: 11, payment_year: 2026, count: 1 },
        { payment_month: 10, payment_year: 2026, count: 1 },
      ],
    });
    expect((await loadReconciliation(period)).otherMonths).toEqual([
      { month: 10, year: 2026, count: 1 },
    ]);
  });

  it('empareja el cobro con el gasto registrado', async () => {
    database({ statements: [row()], expenses: [expenseRow()] });
    const r = await loadReconciliation(period);
    expect(r.statements[0]).toMatchObject({
      creditCardId: 'c1',
      cardIds: ['c1'],
    });
    expect(r.result.lines[0]).toMatchObject({
      verdict: 'matches',
      expenses: [{ id: 'g1', amount: 50_000, isPending: false }],
    });
    // 15 días antes de la primera fecha y 45 después del corte.
    expect(callWith('FROM expenses e')?.values).toEqual([
      '2026-10-05',
      '2027-01-03',
    ]);
  });

  it('la tarjeta que elegiste manda sobre los 4 dígitos', async () => {
    database({
      statements: [row({ credit_card_id: 'c2' })],
      expenses: [expenseRow()],
    });
    const r = await loadReconciliation(period);
    expect(r.statements[0].cardIds).toEqual(['c2']);
    expect(r.result.lines[0].verdict).toBe('wrong_card');
  });

  it('trae el presupuesto de cada categoría de pago una sola vez', async () => {
    database({
      statements: [
        row({ payment_category_id: 'k9' }),
        row({ id: 's2', payment_category_id: 'k9' }),
      ],
    });
    const r = await loadReconciliation(period);
    expect(r.budgets).toEqual({ k9: { expected: 300_000, paid: 120_000 } });
    expect(calls().filter((c) => c.text.includes('FROM budgets'))).toHaveLength(
      1
    );
  });

  it('sugiere la categoría que usaste en un comercio parecido', async () => {
    database({
      statements: [row()],
      expenses: [expenseRow({ amount: '9000', date: '2026-10-25' })],
    });
    const { result, suggestions } = await loadReconciliation(period);
    expect(suggestions).toEqual({
      [`s1#${result.lines[0].line.key}`]: 'k1',
    });
  });

  it('avisa de un cobro del banco que no estaba en el extracto anterior', async () => {
    const fee = line({ type: 'fee', fee: 'insurance', description: 'Seguro' });
    database({
      statements: [row({}, statement([fee]))],
      previous: [{ data: statement([]) }],
    });
    const { result } = await loadReconciliation(period);
    expect(result.lines[0].alerts.map((a) => a.type)).toEqual(['new_fee']);
    expect(callWith('SELECT data FROM')?.values).toEqual([
      'nu',
      '1111',
      '2026-11-19',
      3,
    ]);
  });

  describe('lo que marcaste', () => {
    const decided = async (x: {
      statement_id: string;
      decision: string;
      installment?: number;
    }) => {
      const data = statement([
        line({ installment: x.installment ?? 1, installments: 12 }),
      ]);
      database({
        statements: [row({}, data)],
        decisions: [
          {
            statement_id: x.statement_id,
            line_key: data.lines[0].key,
            decision: x.decision,
            bank: 'nu',
            lastFour: '1111',
          },
        ],
      });
      return (await loadReconciliation(period)).result.lines[0].decision;
    };

    it('vale en su extracto', async () => {
      expect(await decided({ statement_id: 's1', decision: 'disputed' })).toBe(
        'disputed'
      );
    });

    it('una compra a cuotas dada por buena vale en los meses siguientes', async () => {
      const other = { statement_id: 's0', decision: 'correct' };
      expect(await decided({ ...other, installment: 2 })).toBe('correct');
      expect(await decided(other)).toBeNull();
    });

    it('un reclamo de otro mes no se arrastra', async () => {
      expect(
        await decided({
          statement_id: 's0',
          decision: 'disputed',
          installment: 2,
        })
      ).toBeNull();
    });
  });
});

describe('la conciliación de un período no cambia', () => {
  /** Quita lo que se agregó después: el saldo total y las correcciones. */
  const sinAgregados = (r: object) => {
    const { fixes: _fixes, ...rest } = r as {
      fixes?: unknown;
      statements: object[];
    };
    return {
      ...rest,
      statements: rest.statements.map((e) => {
        const {
          totalBalance: _balance,
          totalBalanceSource: _source,
          ...kept
        } = e as Record<string, unknown>;
        return kept;
      }),
    };
  };

  it('devuelve el mismo resultado con un extracto, su gasto y su categoría de pago', async () => {
    database({
      statements: [row({ payment_category_id: 'k2' })],
      expenses: [expenseRow()],
      months: [
        { payment_month: 11, payment_year: 2026, count: 1 },
        { payment_month: 10, payment_year: 2026, count: 2 },
      ],
    });
    const lineOfStatement = {
      type: 'purchase',
      date: '2026-11-10',
      description: 'Panadería Aurora',
      installment: 1,
      installments: 1,
      principal: 50_000,
      interest: 0,
      commission: 0,
      balance: 0,
      rate: 2,
      amount: 50_000,
      key: 'purchase|2026-11-10|panadería aurora|50000',
    };

    const r = await loadReconciliation(period);

    expect(sinAgregados(r)).toEqual({
      period: { id: 'p1', name: 'Diciembre 2026', month: 11, year: 2026 },
      statements: [
        {
          id: 's1',
          bank: 'nu',
          holder: 'Persona Prueba',
          lastFour: '1111',
          numbers: ['1111'],
          start: '2026-10-20',
          cutoff: '2026-11-19',
          dueDate: '2026-12-09',
          minimumPayment: 0,
          totalPayment: 0,
          status: null,
          sumChecks: [],
          foreignSections: [],
          creditCardId: 'c1',
          cardIds: ['c1'],
          paymentCategoryId: 'k2',
          paymentMonth: 11,
          paymentYear: 2026,
          lines: [lineOfStatement],
        },
      ],
      result: {
        lines: [
          {
            statementId: 's1',
            line: lineOfStatement,
            amountDue: 50_000,
            expenses: [
              {
                id: 'g1',
                date: '2026-11-10',
                description: 'Panadería Aurora',
                store: null,
                amount: 50_000,
                method: 'credit',
                creditCardId: 'c1',
                categoryId: 'k1',
                category: 'Mercado',
                period: 'Noviembre 2026',
                isPending: false,
              },
            ],
            candidate: null,
            amountOnly: false,
            alerts: [],
            decision: null,
            verdict: 'matches',
          },
        ],
        leftovers: [],
      },
      cards: [{ id: 'c1', bank: 'Nu', lastFour: '1111', active: true }],
      budgets: { k2: { expected: 300_000, paid: 120_000 } },
      suggestions: {},
      otherMonths: [{ month: 10, year: 2026, count: 2 }],
    });
  });

  it('sin extractos devuelve la respuesta vacía de siempre', async () => {
    database({});
    expect(sinAgregados(await loadReconciliation(period))).toEqual({
      period: { id: 'p1', name: 'Diciembre 2026', month: 11, year: 2026 },
      statements: [],
      result: { lines: [], leftovers: [] },
      cards: [{ id: 'c1', bank: 'Nu', lastFour: '1111', active: true }],
      budgets: {},
      suggestions: {},
      otherMonths: [],
    });
  });
});
