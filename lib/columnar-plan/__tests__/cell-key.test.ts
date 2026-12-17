import {
  PAYMENT_TYPES,
  cellKey,
  domCellId,
  isSplitRow,
  parseCellKey,
} from '../cell-key';

const ROW = '3f2b1c3e-0000-4000-8000-000000000001';

describe('cellKey', () => {
  it('uses the rowId:monthKey:paymentType format', () => {
    expect(cellKey(ROW, 24312, 'debit')).toBe(`${ROW}:24312:debit`);
    expect(cellKey(ROW, 24312, 'credit')).toBe(`${ROW}:24312:credit`);
  });

  it('exposes the payment types defined by the shared types', () => {
    expect(PAYMENT_TYPES).toEqual(['debit', 'credit']);
  });

  it('builds the DOM id with the visible slot', () => {
    expect(domCellId(ROW, 24312, 'total')).toBe(`${ROW}:24312:total`);
    expect(domCellId(ROW, 24312, 'credit')).toBe(`${ROW}:24312:credit`);
  });
});

describe('parseCellKey', () => {
  it('round trips every slot', () => {
    for (const slot of ['debit', 'credit'] as const) {
      expect(parseCellKey(cellKey(ROW, 24312, slot))).toEqual({
        rowId: ROW,
        monthKey: 24312,
        slot,
      });
    }
    expect(parseCellKey(domCellId(ROW, 24312, 'total'))).toEqual({
      rowId: ROW,
      monthKey: 24312,
      slot: 'total',
    });
  });

  it('returns null for malformed keys', () => {
    expect(parseCellKey('')).toBeNull();
    expect(parseCellKey(`${ROW}:24312`)).toBeNull();
    expect(parseCellKey(`${ROW}:abc:debit`)).toBeNull();
    expect(parseCellKey(`${ROW}:24312:cash`)).toBeNull();
    expect(parseCellKey(`${ROW}:24312:debit:x`)).toBeNull();
  });
});

describe('isSplitRow', () => {
  it('is true only for expense rows', () => {
    expect(isSplitRow({ section: 'expense' })).toBe(true);
    expect(isSplitRow({ section: 'income' })).toBe(false);
    expect(isSplitRow({ section: 'saving' })).toBe(false);
  });
});
