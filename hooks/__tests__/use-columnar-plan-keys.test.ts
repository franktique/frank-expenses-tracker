import { act, renderHook, waitFor } from '@testing-library/react';
import { useColumnarPlan } from '@/hooks/use-columnar-plan';
import * as api from '@/lib/columnar-plan/api-client';
import { cellKey } from '@/lib/columnar-plan/cell-key';

jest.mock('@/lib/columnar-plan/api-client', () => ({
  ...jest.requireActual('@/lib/columnar-plan/api-client'),
  fetchPlan: jest.fn(),
  putCells: jest.fn(),
  deleteMonth: jest.fn(),
  deleteRow: jest.fn(),
}));

const INCOME = '11111111-1111-4111-8111-111111111111';
const EXPENSE = '22222222-2222-4222-8222-222222222222';
const OTHER = '33333333-3333-4333-8333-333333333333';
const M0 = 2027 * 12;
const M1 = M0 + 1;
const M2 = M0 + 2;

const row = (id: string, section: 'income' | 'expense', order: number) => ({
  id,
  section,
  name: id,
  categoryId: section === 'expense' ? `cat-${id}` : null,
  categoryDeleted: false,
  subgroupId: null,
  displayOrder: order,
  isHidden: false,
});

const cell = (
  rowId: string,
  monthKey: number,
  paymentType: 'debit' | 'credit',
  amount: string
) => ({ rowId, monthKey, paymentType, amount });

const detail = {
  plan: {
    id: 'p1',
    name: 'Plan',
    startMonthKey: M0,
    monthCount: 3,
    updatedAt: '',
    initialBalance: '0',
    viewState: {},
    revision: 3,
  },
  subgroups: [],
  rows: [
    row(INCOME, 'income', 0),
    row(EXPENSE, 'expense', 1),
    row(OTHER, 'expense', 2),
  ],
  cells: [
    cell(INCOME, M0, 'debit', '1000'),
    cell(INCOME, M1, 'debit', '1000'),
    cell(EXPENSE, M0, 'debit', '100'),
    cell(EXPENSE, M0, 'credit', '40'),
    cell(EXPENSE, M1, 'debit', '110'),
    cell(EXPENSE, M1, 'credit', '45'),
    cell(OTHER, M2, 'credit', '7'),
  ],
};

const sortedKeys = (cells: ReadonlyMap<string, number>) =>
  Array.from(cells.keys()).sort();

async function loadHook() {
  const hook = renderHook(() => useColumnarPlan('p1'));
  await waitFor(() => expect(hook.result.current.status).toBe('ready'));
  return hook;
}

describe('useColumnarPlan cell keys', () => {
  beforeEach(() => {
    (api.fetchPlan as jest.Mock).mockResolvedValue(detail);
    (api.putCells as jest.Mock).mockReset();
    (api.putCells as jest.Mock).mockResolvedValue({
      revision: 4,
      conflict: false,
      applied: 1,
      skipped: 0,
    });
  });

  it('loads each cell under its rowId, month and payment type', async () => {
    const { result } = await loadHook();
    expect(Object.fromEntries(result.current.cells)).toEqual({
      [cellKey(INCOME, M0, 'debit')]: 100000,
      [cellKey(INCOME, M1, 'debit')]: 100000,
      [cellKey(EXPENSE, M0, 'debit')]: 10000,
      [cellKey(EXPENSE, M0, 'credit')]: 4000,
      [cellKey(EXPENSE, M1, 'debit')]: 11000,
      [cellKey(EXPENSE, M1, 'credit')]: 4500,
      [cellKey(OTHER, M2, 'credit')]: 700,
    });
  });

  it('removing a month removes both slots of that month only', async () => {
    (api.deleteMonth as jest.Mock).mockResolvedValue({
      revision: 4,
      conflict: false,
      plan: { ...detail.plan, startMonthKey: M1, monthCount: 2, revision: 4 },
    });
    const { result } = await loadHook();

    await act(async () => {
      await result.current.deleteFirstMonth();
    });

    expect(api.deleteMonth).toHaveBeenCalledWith('p1', 'first', 3);
    expect(sortedKeys(result.current.cells)).toEqual(
      [
        cellKey(INCOME, M1, 'debit'),
        cellKey(EXPENSE, M1, 'debit'),
        cellKey(EXPENSE, M1, 'credit'),
        cellKey(OTHER, M2, 'credit'),
      ].sort()
    );
  });

  it('removing a row removes every key of that row and none of the others', async () => {
    (api.deleteRow as jest.Mock).mockResolvedValue({
      revision: 4,
      conflict: false,
    });
    const { result } = await loadHook();

    await act(async () => {
      await result.current.removeRow(EXPENSE);
    });

    expect(sortedKeys(result.current.cells)).toEqual(
      [
        cellKey(INCOME, M0, 'debit'),
        cellKey(INCOME, M1, 'debit'),
        cellKey(OTHER, M2, 'credit'),
      ].sort()
    );
  });

  it('undo and redo restore the cell of each payment type', async () => {
    const { result } = await loadHook();
    const debitKey = cellKey(EXPENSE, M0, 'debit');
    const creditKey = cellKey(EXPENSE, M0, 'credit');

    act(() => result.current.setCell(EXPENSE, M0, 'credit', 9000));
    expect(result.current.cells.get(creditKey)).toBe(9000);
    expect(result.current.cells.get(debitKey)).toBe(10000);

    act(() => result.current.undo());
    expect(result.current.cells.get(creditKey)).toBe(4000);
    expect(result.current.cells.get(debitKey)).toBe(10000);
    await waitFor(() =>
      expect(api.putCells).toHaveBeenLastCalledWith('p1', {
        baseRevision: 3,
        changes: [
          { rowId: EXPENSE, monthKey: M0, paymentType: 'credit', amount: '40' },
        ],
      })
    );

    act(() => result.current.redo());
    expect(result.current.cells.get(creditKey)).toBe(9000);
    expect(result.current.cells.get(debitKey)).toBe(10000);
    await waitFor(() =>
      expect(api.putCells).toHaveBeenLastCalledWith('p1', {
        baseRevision: 4,
        changes: [
          { rowId: EXPENSE, monthKey: M0, paymentType: 'credit', amount: '90' },
        ],
      })
    );
  });

  it('editing the debit slot leaves the credit slot of the same month alone', async () => {
    const { result } = await loadHook();

    act(() => result.current.setCell(EXPENSE, M1, 'debit', 0));

    expect(result.current.cells.has(cellKey(EXPENSE, M1, 'debit'))).toBe(false);
    expect(result.current.cells.get(cellKey(EXPENSE, M1, 'credit'))).toBe(4500);
  });
});
