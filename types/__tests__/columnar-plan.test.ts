import {
  cellChangeSchema,
  paymentTypeSchema,
  preloadSourceQuerySchema,
  viewStateSchema,
} from '../columnar-plan';

const ROW_ID = '3f2b8c1e-5a4d-4e6f-8a9b-0c1d2e3f4a5b';

describe('paymentTypeSchema', () => {
  it.each(['debit', 'credit'])('accepts %s', (value) => {
    expect(paymentTypeSchema.parse(value)).toBe(value);
  });

  it.each(['cash', 'Debit', '', 'total'])('rejects %p', (value) => {
    expect(paymentTypeSchema.safeParse(value).success).toBe(false);
  });
});

describe('cellChangeSchema', () => {
  it('defaults paymentType to debit', () => {
    expect(
      cellChangeSchema.parse({ rowId: ROW_ID, monthKey: 24324, amount: '10' })
    ).toEqual({
      rowId: ROW_ID,
      monthKey: 24324,
      paymentType: 'debit',
      amount: '10',
    });
  });

  it('keeps an explicit credit', () => {
    expect(
      cellChangeSchema.parse({
        rowId: ROW_ID,
        monthKey: 24324,
        paymentType: 'credit',
        amount: '10.5',
      })
    ).toEqual({
      rowId: ROW_ID,
      monthKey: 24324,
      paymentType: 'credit',
      amount: '10.5',
    });
  });

  it('rejects an unknown paymentType', () => {
    const result = cellChangeSchema.safeParse({
      rowId: ROW_ID,
      monthKey: 24324,
      paymentType: 'cash',
      amount: '10',
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(['paymentType']);
    }
  });
});

describe('viewStateSchema.paymentView', () => {
  it.each(['split', 'total'])('accepts %s', (value) => {
    expect(viewStateSchema.parse({ paymentView: value })).toEqual({
      paymentView: value,
    });
  });

  it('is optional', () => {
    expect(viewStateSchema.parse({})).toEqual({});
  });

  it('rejects other values', () => {
    const result = viewStateSchema.safeParse({ paymentView: 'both' });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].path).toEqual(['paymentView']);
    }
  });
});

describe('preloadSourceQuerySchema.type', () => {
  it.each(['simulation', 'period', 'period_actuals'])('accepts %s', (type) => {
    expect(preloadSourceQuerySchema.parse({ type, sourceId: '5' })).toEqual({
      type,
      sourceId: '5',
    });
  });

  it('rejects an unknown type', () => {
    expect(
      preloadSourceQuerySchema.safeParse({ type: 'budget', sourceId: '5' })
        .success
    ).toBe(false);
  });
});

describe('cellChangeSchema amount sign and limits', () => {
  const parse = (amount: string) =>
    cellChangeSchema.safeParse({ rowId: ROW_ID, monthKey: 1, amount });

  it.each(['-500', '-0.5', '-999999999999', '999999999999'])(
    'accepts %s',
    (amount) => {
      expect(parse(amount)).toEqual({
        success: true,
        data: { rowId: ROW_ID, monthKey: 1, paymentType: 'debit', amount },
      });
    }
  );

  it.each(['-999999999999.99', '999999999999.99', '--5', '-', '-1.234'])(
    'rejects %s',
    (amount) => {
      expect(parse(amount).success).toBe(false);
    }
  );
});
