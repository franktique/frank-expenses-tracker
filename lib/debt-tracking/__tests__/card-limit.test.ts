import { cardLimitSummary, parseLimitInput, visibleCards } from '../card-limit';

const STATEMENT = { totalBalance: 3_200_000, cutoff: '2026-11-18' };

describe('cardLimitSummary', () => {
  it('uses the statement balance over the debts and reports the difference', () => {
    expect(
      cardLimitSummary({
        limit: 10_000_000,
        debtsBalance: 3_150_000,
        statement: STATEMENT,
      })
    ).toEqual({
      limit: 10_000_000,
      balance: 3_200_000,
      balanceSource: 'statement',
      balanceCutoff: '2026-11-18',
      available: 6_800_000,
      usedPercent: 32,
      overLimit: false,
      debtsBalance: 3_150_000,
      debtsDifference: -50_000,
    });
  });

  it('falls back to the debts when there is no statement', () => {
    expect(
      cardLimitSummary({
        limit: 10_000_000,
        debtsBalance: 3_200_000,
        statement: null,
      })
    ).toEqual({
      limit: 10_000_000,
      balance: 3_200_000,
      balanceSource: 'debts',
      balanceCutoff: null,
      available: 6_800_000,
      usedPercent: 32,
      overLimit: false,
      debtsBalance: 3_200_000,
      debtsDifference: null,
    });
  });

  it.each([null, 0])('has no available limit when the limit is %s', (limit) => {
    expect(
      cardLimitSummary({ limit, debtsBalance: 500_000, statement: null })
    ).toEqual({
      limit: null,
      balance: 500_000,
      balanceSource: 'debts',
      balanceCutoff: null,
      available: null,
      usedPercent: null,
      overLimit: false,
      debtsBalance: 500_000,
      debtsDifference: null,
    });
  });

  it('reports a negative available limit and over 100 % when the balance exceeds the limit', () => {
    expect(
      cardLimitSummary({
        limit: 1_000_000,
        debtsBalance: 0,
        statement: { totalBalance: 1_250_000, cutoff: '2026-11-18' },
      })
    ).toEqual({
      limit: 1_000_000,
      balance: 1_250_000,
      balanceSource: 'statement',
      balanceCutoff: '2026-11-18',
      available: -250_000,
      usedPercent: 125,
      overLimit: true,
      debtsBalance: 0,
      debtsDifference: -1_250_000,
    });
  });

  it('does not flag a balance equal to the limit as over the limit', () => {
    const summary = cardLimitSummary({
      limit: 1_000_000,
      debtsBalance: 1_000_000,
      statement: null,
    });
    expect(summary.available).toBe(0);
    expect(summary.usedPercent).toBe(100);
    expect(summary.overLimit).toBe(false);
  });

  it('rounds a statement balance with decimals before subtracting', () => {
    expect(
      cardLimitSummary({
        limit: 10_000_000,
        debtsBalance: 3_200_000,
        statement: { totalBalance: 3_199_999.6, cutoff: '2026-11-18' },
      })
    ).toEqual({
      limit: 10_000_000,
      balance: 3_200_000,
      balanceSource: 'statement',
      balanceCutoff: '2026-11-18',
      available: 6_800_000,
      usedPercent: 32,
      overLimit: false,
      debtsBalance: 3_200_000,
      debtsDifference: 0,
    });
  });
});

describe('parseLimitInput', () => {
  it.each([
    ['10000000', 10_000_000],
    ['10.000.000', 10_000_000],
    ['  500 ', 500],
    ['', null],
    ['   ', null],
    ['0', null],
  ])('accepts %j as %s', (text, value) => {
    expect(parseLimitInput(text)).toEqual({ ok: true, value });
  });

  it('rejects a negative number', () => {
    expect(parseLimitInput('-5')).toEqual({
      ok: false,
      error: 'El cupo no puede ser negativo',
    });
  });

  it.each(['1,5', '1.5', 'abc', '10.00', '1e6'])(
    'rejects %j as not an integer',
    (text) => {
      expect(parseLimitInput(text)).toEqual({
        ok: false,
        error: 'El cupo debe ser un número entero',
      });
    }
  );
});

describe('visibleCards', () => {
  const card = (
    bank_name: string,
    last_four_digits: string,
    is_active: boolean
  ) => ({
    id: `${bank_name}-${last_four_digits}`,
    bank_name,
    franchise: 'visa',
    last_four_digits,
    is_active,
    cutoff_day: null,
    credit_limit: null,
  });
  const entry = (
    c: ReturnType<typeof card>,
    debts_count: number,
    statements: { id: string }[] = []
  ) => ({ card: c, debts_count, statements });

  it('keeps active cards without debts and drops inactive cards with nothing', () => {
    const activeEmpty = entry(card('Nu', '1111', true), 0);
    const inactiveEmpty = entry(card('Davivienda', '2222', false), 0);
    expect(visibleCards([activeEmpty, inactiveEmpty])).toEqual([activeEmpty]);
  });

  it('keeps inactive cards that have debts or statements', () => {
    const withDebts = entry(card('Nu', '1111', false), 2);
    const withStatements = entry(card('Nu', '2222', false), 0, [{ id: 's1' }]);
    expect(visibleCards([withDebts, withStatements])).toEqual([
      withDebts,
      withStatements,
    ]);
  });

  it('sorts active first, then by bank name and last four digits', () => {
    const inactive = entry(card('Aval', '0001', false), 1);
    const nu2 = entry(card('Nu', '2222', true), 0);
    const nu1 = entry(card('Nu', '1111', true), 0);
    const bancolombia = entry(card('Bancolombia', '9999', true), 0);
    expect(visibleCards([inactive, nu2, nu1, bancolombia])).toEqual([
      bancolombia,
      nu1,
      nu2,
      inactive,
    ]);
  });
});
