import {
  buildPositions,
  resolveCell,
  stepHorizontal,
  type GridPosition,
} from '../grid-positions';

const expense = { id: 'e1', section: 'expense' as const };
const income = { id: 'i1', section: 'income' as const };
const saving = { id: 's1', section: 'saving' as const };

describe('buildPositions', () => {
  it('gives two positions per month in split view', () => {
    expect(buildPositions([10, 11], 'split')).toEqual([
      { monthKey: 10, slot: 'debit' },
      { monthKey: 10, slot: 'credit' },
      { monthKey: 11, slot: 'debit' },
      { monthKey: 11, slot: 'credit' },
    ]);
  });

  it('gives one total position per month in total view', () => {
    expect(buildPositions([10, 11], 'total')).toEqual([
      { monthKey: 10, slot: 'total' },
      { monthKey: 11, slot: 'total' },
    ]);
  });

  it('contributes no positions for hidden or collapsed months', () => {
    expect(buildPositions([], 'split')).toEqual([]);
    expect(buildPositions([24], 'split').map((p) => p.monthKey)).toEqual([
      24, 24,
    ]);
  });
});

describe('resolveCell truth table', () => {
  it('split + expense: each slot is its own editable cell', () => {
    expect(
      resolveCell(expense, { monthKey: 10, slot: 'credit' }, 'split')
    ).toEqual({
      rowId: 'e1',
      monthKey: 10,
      slot: 'credit',
      storage: ['credit'],
      editable: true,
      domSlot: 'credit',
    });
    expect(
      resolveCell(expense, { monthKey: 10, slot: 'debit' }, 'split')
    ).toEqual({
      rowId: 'e1',
      monthKey: 10,
      slot: 'debit',
      storage: ['debit'],
      editable: true,
      domSlot: 'debit',
    });
  });

  it.each([income, saving])(
    'split + non-split row: debit position is editable, credit is not',
    (row) => {
      expect(
        resolveCell(row, { monthKey: 10, slot: 'debit' }, 'split')
      ).toEqual({
        rowId: row.id,
        monthKey: 10,
        slot: 'debit',
        storage: ['debit'],
        editable: true,
        domSlot: 'debit',
      });
      expect(
        resolveCell(row, { monthKey: 10, slot: 'credit' }, 'split')
      ).toEqual({
        rowId: row.id,
        monthKey: 10,
        slot: 'credit',
        storage: ['debit'],
        editable: false,
        domSlot: 'debit',
      });
    }
  );

  it('total + expense: focusable, not editable, stores both types', () => {
    expect(
      resolveCell(expense, { monthKey: 10, slot: 'total' }, 'total')
    ).toEqual({
      rowId: 'e1',
      monthKey: 10,
      slot: 'total',
      storage: ['debit', 'credit'],
      editable: false,
      domSlot: 'total',
    });
  });

  it('total + non-split row: editable and stored in debit', () => {
    expect(
      resolveCell(income, { monthKey: 10, slot: 'total' }, 'total')
    ).toEqual({
      rowId: 'i1',
      monthKey: 10,
      slot: 'total',
      storage: ['debit'],
      editable: true,
      domSlot: 'total',
    });
  });
});

describe('stepHorizontal', () => {
  const split: GridPosition[] = buildPositions([10, 11, 12], 'split');

  it('moves one position at a time on expense rows', () => {
    expect(stepHorizontal(expense, 0, 1, split, 'split')).toBe(1);
    expect(stepHorizontal(expense, 1, 1, split, 'split')).toBe(2);
    expect(stepHorizontal(expense, 2, -1, split, 'split')).toBe(1);
  });

  it('skips the duplicate DOM cell on income rows', () => {
    expect(stepHorizontal(income, 0, 1, split, 'split')).toBe(2);
    expect(stepHorizontal(income, 2, -1, split, 'split')).toBe(0);
    expect(stepHorizontal(saving, 3, 1, split, 'split')).toBe(4);
  });

  it('from the credit position of an income row, steps to the neighbour month', () => {
    expect(stepHorizontal(income, 1, 1, split, 'split')).toBe(2);
    expect(stepHorizontal(income, 1, -1, split, 'split')).toBe(1);
  });

  it('stays in place at the edges', () => {
    expect(stepHorizontal(expense, 0, -1, split, 'split')).toBe(0);
    expect(stepHorizontal(expense, 5, 1, split, 'split')).toBe(5);
    expect(stepHorizontal(income, 4, 1, split, 'split')).toBe(4);
  });

  it('steps month by month in total view', () => {
    const total = buildPositions([10, 11, 12], 'total');
    expect(stepHorizontal(expense, 0, 1, total, 'total')).toBe(1);
    expect(stepHorizontal(income, 2, -1, total, 'total')).toBe(1);
  });

  it('keeps the position index when moving vertically (index is unchanged)', () => {
    const idx = 3;
    expect(split[idx]).toEqual({ monthKey: 11, slot: 'credit' });
    expect(resolveCell(expense, split[idx], 'split').slot).toBe('credit');
  });

  it('returns the same index for an out-of-range position', () => {
    expect(stepHorizontal(expense, 99, 1, split, 'split')).toBe(99);
  });
});
