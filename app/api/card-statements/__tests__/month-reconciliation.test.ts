/**
 * @jest-environment node
 */
const mockSql = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

import { NextRequest } from 'next/server';
import { line, statement } from '@/lib/card-statements/__tests__/factory';
import { loadReconciliation } from '@/lib/card-statements/server';
import type { PeriodRow } from '@/lib/period-resolver';
import { GET } from '../route';

type Call = { text: string; values: unknown[] };
const calls = (): Call[] =>
  mockSql.mock.calls.map(([strings, ...values]) => ({
    text: (strings as string[]).join('?').replace(/\s+/g, ' '),
    values,
  }));
const callWith = (part: string) => calls().find((c) => c.text.includes(part));

const PERIOD_ID = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b';
const period = {
  id: PERIOD_ID,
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
const EXPENSE = {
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
};

const printed = {
  ...statement([line()], { minimumPayment: 50_000, totalPayment: 50_000 }),
  totalBalance: 900_000,
  totalBalanceSource: 'printed',
};
const { id: _id, ...printedData } = printed;
// Una fila de antes de guardar el saldo total, de otro banco.
const oldData = statement([], {
  bank: 'davivienda',
  lastFour: '2222',
  numbers: ['2222'],
  minimumPayment: 80_000,
  totalPayment: 200_000,
});
const { id: _oldId, ...oldRow } = oldData;
const rows = [
  {
    id: 's1',
    credit_card_id: null,
    payment_category_id: null,
    payment_month: 11,
    payment_year: 2026,
    data: printedData,
  },
  {
    id: 's2',
    credit_card_id: null,
    payment_category_id: null,
    payment_month: 11,
    payment_year: 2026,
    data: oldRow,
  },
];

function database(fixes: unknown[] = []) {
  mockSql.mockImplementation((strings: string[], ...values: unknown[]) => {
    const text = strings.join('?').replace(/\s+/g, ' ');
    const answer = (): unknown[] => {
      if (text.includes('FROM periods WHERE id'))
        return values[0] === PERIOD_ID ? [period] : [];
      if (text.includes('FROM periods')) return [];
      if (text.includes('FROM credit_cards')) return [CARD];
      if (text.includes('COUNT(*)::int'))
        return [
          { payment_month: 11, payment_year: 2026, count: 2 },
          { payment_month: 10, payment_year: 2026, count: 1 },
        ];
      if (text.includes('card_statement_fixes')) return fixes;
      if (text.includes('FROM card_statement_decisions')) return [];
      if (text.includes('SELECT data FROM card_statements')) return [];
      if (text.includes('FROM card_statements')) return rows;
      if (text.includes('AS start')) return [{ start: '2026-01-01' }];
      if (text.includes('FROM budgets')) return [{ total: '300000' }];
      if (text.includes('SUM(amount)')) return [{ total: '120000' }];
      if (text.includes('FROM expenses e')) return [EXPENSE];
      throw new Error(`Consulta sin respuesta: ${text}`);
    };
    return Promise.resolve(answer());
  });
}

const get = (query: string) =>
  GET(new NextRequest(`http://t/api/card-statements${query}`));

beforeEach(() => {
  mockSql.mockReset();
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('GET /api/card-statements?month&year', () => {
  const LINE_KEY = 'purchase|2026-11-10|panadería aurora|50000';

  it('reconciles the month without a period', async () => {
    database([
      { statement_id: 's1', line_key: LINE_KEY, fix_type: 'move_card' },
      { statement_id: 's1', line_key: 'expense|g9', fix_type: 'register' },
    ]);
    const res = await get('?month=11&year=2026');

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      period: null,
      statements: [
        {
          ...printedData,
          id: 's1',
          creditCardId: 'c1',
          cardIds: ['c1'],
          paymentCategoryId: null,
          paymentMonth: 11,
          paymentYear: 2026,
          totalBalance: 900_000,
          totalBalanceSource: 'printed',
        },
        {
          ...oldRow,
          id: 's2',
          creditCardId: null,
          cardIds: [],
          paymentCategoryId: null,
          paymentMonth: 11,
          paymentYear: 2026,
          totalBalance: 80_000,
          totalBalanceSource: 'computed',
        },
      ],
      result: {
        lines: [
          {
            statementId: 's1',
            line: { ...printedData.lines[0] },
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
      budgets: {},
      suggestions: {},
      otherMonths: [{ month: 10, year: 2026, count: 1 }],
      fixes: {
        [`s1#${LINE_KEY}`]: 'move_card',
        's1#expense|g9': 'register',
      },
    });
    expect(callWith('WHERE payment_month')?.values).toEqual([11, 2026]);
    expect(callWith('FROM budgets')).toBeUndefined();
  });

  it('answers with no fixes when none were recorded', async () => {
    database();
    const res = await get('?month=11&year=2026');
    expect((await res.json()).fixes).toEqual({});
  });

  it.each([
    ['month 12', '?month=12&year=2026'],
    ['month -1', '?month=-1&year=2026'],
    ['a fractional month', '?month=1.5&year=2026'],
    ['a text month', '?month=abc&year=2026'],
    ['a text year', '?month=11&year=abc'],
    ['a fractional year', '?month=11&year=2026.5'],
  ])('rejects %s', async (_n, query) => {
    database();
    const res = await get(query);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      code: 'invalid',
      error: 'Mes o año inválido',
    });
    expect(mockSql).not.toHaveBeenCalled();
  });
});

describe('GET /api/card-statements?period_id', () => {
  it('answers what loadReconciliation answers for that period', async () => {
    database();
    const res = await get(`?period_id=${PERIOD_ID}`);
    expect(res.status).toBe(200);
    const body = await res.json();

    mockSql.mockClear();
    database();
    expect(body).toEqual(
      JSON.parse(JSON.stringify(await loadReconciliation(period)))
    );
    expect(body.period).toEqual({
      id: PERIOD_ID,
      name: 'Diciembre 2026',
      month: 11,
      year: 2026,
    });
    expect(body.budgets).toEqual({});
    expect(body.otherMonths).toEqual([{ month: 10, year: 2026, count: 1 }]);
  });
});
