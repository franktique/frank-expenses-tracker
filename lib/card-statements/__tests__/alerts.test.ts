import {
  lineAlerts,
  almostSameDay,
  expectedInstallment,
  totalInterest,
  monthlyRate,
  doubleChargeText,
  feeAlert,
} from '../alerts';
import { words, similarity } from '../similarity';
import { statement, line } from './factory';
import type { StoredStatement, StatementLine } from '@/types/card-statements';

const notices = (
  l: Partial<StatementLine>,
  e: Partial<StoredStatement> = {}
) => {
  const ex = statement([line(l)], e);
  return lineAlerts(ex.lines[0], ex).map((a) => [a.type, a.serious]);
};
const text = (l: Partial<StatementLine>, e: Partial<StoredStatement> = {}) => {
  const ex = statement([line(l)], e);
  return lineAlerts(ex.lines[0], ex)[0].text.replace(/\s/g, ' ');
};

describe('cobros raros', () => {
  it('una compra normal, un cargo y un pago no avisan nada', () => {
    expect(notices({})).toEqual([]);
    expect(notices({ type: 'fee', interest: 900 })).toEqual([]);
    expect(
      notices({ type: 'payment', description: 'Compra nacional' })
    ).toEqual([]);
  });

  it.each(['COMPRA NACIONAL', 'Compra internacional '])(
    '"%s" no dice el comercio',
    (description) => {
      expect(notices({ description })).toEqual([['unnamed_merchant', true]]);
      expect(notices({ description, type: 'cash_advance' })).toHaveLength(1);
      expect(notices({ description: `${description}x` })).toEqual([]);
    }
  );

  it('las cuotas que van según la fecha de corte', () => {
    expect(expectedInstallment('2026-11-19', '2026-11-19')).toBe(1);
    expect(expectedInstallment('2026-10-20', '2026-11-19')).toBe(1);
    expect(expectedInstallment('2026-10-19', '2026-11-19')).toBe(2);
    expect(expectedInstallment('2025-11-10', '2026-11-19')).toBe(13);
  });

  it.each([
    [1, []],
    [2, []],
    [3, []],
    [4, []],
    [5, [['wrong_installment', true]]],
  ])('van 3 cuotas y cobran la %i', (installment, expected) => {
    const r = notices({ date: '2026-09-10', installment, installments: 12 });
    expect(r.filter(([t]) => t === 'wrong_installment')).toEqual(
      installment === 1 ? [['wrong_installment', true]] : expected
    );
  });

  it('avisa cuánto cuesta una compra diferida, sin alarmar', () => {
    const l = { amount: 1_000_000, installment: 1, installments: 12 };
    expect(notices(l)).toEqual([['deferred', false]]);
    expect(notices({ ...l, installment: 2 })).toEqual([]);
    expect(text(l)).toBe(
      'Quedó a 12 cuotas. Terminarla de pagar así cuesta unos $ 130.000 en intereses.'
    );
    // 26,82 % efectivo anual es 2 % mensual: la misma cuenta.
    expect(text({ ...l, rate: 26.824 }, { bank: 'falabella' })).toContain(
      '$ 130.000'
    );
    expect(text({ ...l, rate: null })).toBe('Quedó a 12 cuotas.');
  });

  it('las tasas', () => {
    expect(monthlyRate(26.8241795)).toBeCloseTo(0.02, 6);
    expect(totalInterest(1_000_000, 12, 0.02)).toBe(130_000);
  });

  it('el interés que no sale de la tasa impresa', () => {
    const l = { installment: 3, installments: 12, date: '2026-09-10' };
    // 100.000 al 2 % son 2.000; hasta 2.400 es redondeo.
    const base = { ...l, balance: 90_000, principal: 10_000, rate: 2 };
    expect(notices({ ...base, interest: 2_400 })).toEqual([]);
    expect(notices({ ...base, interest: 2_401 })).toEqual([
      ['high_interest', true],
    ]);
    // En la segunda cuota Nu cobra dos meses.
    const dos = { ...base, installment: 2, date: '2026-10-10' };
    expect(notices({ ...dos, interest: 4_700 })).toEqual([]);
    expect(notices({ ...dos, interest: 4_701 })).toEqual([
      ['high_interest', true],
    ]);
    // Los demás bancos no imprimen una tasa que permita la cuenta.
    expect(
      notices({ ...base, interest: 9_000 }, { bank: 'falabella' })
    ).toEqual([]);
    expect(notices({ ...base, rate: null, interest: 9_000 })).toEqual([]);
    expect(notices({ installments: 1, interest: 1 })).toEqual([
      ['high_interest', true],
    ]);
  });

  it('la mora siempre es grave', () => {
    expect(notices({ type: 'late', fee: 'late_interest' })).toEqual([
      ['late', true],
    ]);
    const balance = { type: 'late', fee: 'overdue_balance' } as const;
    expect(notices(balance)).toEqual([['overdue_balance', true]]);
    expect(text(balance)).toContain('ningún pago');
    const e = statement([line(balance), line({ type: 'payment' })]);
    expect(lineAlerts(e.lines[0], e)[0].text).toContain('una parte');
  });

  it('cuenta el doble cobro', () => {
    expect(doubleChargeText(['2026-11-08', '2026-11-08'], 1)).toBe(
      'Cobrado 2 veces el 8 nov, y tú registraste 1.'
    );
    expect(
      doubleChargeText(['2026-11-09', '2026-11-08', '2026-11-09'], 0)
    ).toBe(
      'Cobrado 3 veces entre el 8 nov y el 9 nov, y tú no registraste ninguno.'
    );
    expect(doubleChargeText(['2026-11-08', '2026-11-08'], 2)).toContain(
      'registraste 2'
    );
    expect(almostSameDay('2026-11-08', '2026-11-09')).toBe(true);
    expect(almostSameDay('2026-11-08', '2026-11-10')).toBe(false);
  });
});

describe('nombres de comercios', () => {
  it('quita tildes, signos y palabras que no dicen nada', () => {
    expect(words('Compra en la Panadería AURORA S.A.S.')).toEqual([
      'panaderia',
      'aurora',
    ]);
    expect(words('Tienda D1')).toEqual(['d1']);
  });

  it.each([
    ['Panadería Aurora', 'panaderia aurora sede norte', 1],
    ['Panadería Aurora', 'Panadería Luna', 0.5],
    ['Panader', 'Panadería', 1],
    ['Pan', 'Panadería', 0],
    ['Tienda', 'Tienda', 0],
    ['Aurora', '', 0],
  ])('%s y %s se parecen %d', (a, b, n) => {
    expect(similarity(a, b)).toBe(n);
    expect(similarity(b, a)).toBe(n);
  });
});

describe('cobros del banco que cambian', () => {
  const fee = (x: Partial<StatementLine> = {}) =>
    statement([
      line({ type: 'fee', fee: 'insurance', description: 'Seguro', ...x }),
    ]).lines;
  const alertFor = (x: Partial<StatementLine>, ...past: StatementLine[][]) =>
    feeAlert(fee(x)[0], past)?.text ?? null;

  it('avisa del que no estaba en los anteriores', () => {
    expect(alertFor({}, [], [])).toContain('2 extractos anteriores');
    expect(alertFor({}, [])).toContain('extracto anterior');
    expect(alertFor({}, [], fee())).toBeNull();
  });

  it('avisa solo si subió más de 20 %', () => {
    const past = fee({ amount: 10_000 });
    expect(alertFor({ amount: 12_000 }, past)).toBeNull();
    expect(alertFor({ amount: 12_001 }, past)).toMatch(/Subió.*10/);
    expect(alertFor({ amount: 5_000 }, past)).toBeNull();
  });

  it('compara cada cobro con el suyo, sin mirar fechas ni números', () => {
    const past = fee({ description: 'SEGURO 10-2026' });
    expect(alertFor({ description: 'Seguro 11-2026' }, past)).toBeNull();
    expect(alertFor({ description: 'Seguro de viaje' }, past)).not.toBeNull();
    expect(alertFor({ fee: 'handling_fee' }, past)).not.toBeNull();
  });

  it('no se mete con intereses ni con compras', () => {
    expect(alertFor({ fee: 'interest' }, [])).toBeNull();
    expect(alertFor({ type: 'purchase', fee: undefined }, [])).toBeNull();
  });
});
