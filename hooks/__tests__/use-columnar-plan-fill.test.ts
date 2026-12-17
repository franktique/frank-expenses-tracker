import { act, renderHook, waitFor } from '@testing-library/react';
import { useColumnarPlan } from '@/hooks/use-columnar-plan';
import * as api from '@/lib/columnar-plan/api-client';
import { cellKey } from '@/lib/columnar-plan/cell-key';
import { planFill } from '@/lib/columnar-plan/fill-actions';

jest.mock('@/lib/columnar-plan/api-client', () => ({
  ...jest.requireActual('@/lib/columnar-plan/api-client'),
  fetchPlan: jest.fn(),
  putCells: jest.fn(),
}));

const START = 2027 * 12;
const ROW = '22222222-2222-4222-8222-222222222222';
const CAT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const detail = {
  plan: {
    id: 'p1',
    name: 'Plan',
    startMonthKey: START,
    monthCount: 3,
    updatedAt: '',
    initialBalance: '0',
    viewState: {},
    revision: 3,
  },
  subgroups: [],
  rows: [
    {
      id: ROW,
      section: 'expense',
      name: 'Arriendo',
      categoryId: CAT,
      categoryDeleted: false,
      subgroupId: null,
      displayOrder: 0,
      isHidden: false,
    },
  ],
  cells: [
    { rowId: ROW, monthKey: START, paymentType: 'debit', amount: '100' },
    { rowId: ROW, monthKey: START, paymentType: 'credit', amount: '50' },
  ],
};

const amountAt = (
  cells: ReadonlyMap<string, number>,
  monthKey: number,
  paymentType: 'debit' | 'credit'
) => cells.get(cellKey(ROW, monthKey, paymentType)) ?? 0;

const MONTHS = [START, START + 1, START + 2];

const fillPlan = (
  cells: ReadonlyMap<string, number>,
  rowIds: string[] = [ROW]
) =>
  planFill({
    source: { kind: 'month', monthKey: START },
    lastSelectedMonthKey: START,
    dropMonthKey: START + 2,
    rows: rowIds.map((id) => ({ id, section: 'expense' as const })),
    planMonthKeys: MONTHS,
    cells,
    collapsedYears: [],
    paymentView: 'split',
  });

describe('useColumnarPlan applyFill', () => {
  beforeEach(() => {
    (api.fetchPlan as jest.Mock).mockResolvedValue(detail);
    (api.putCells as jest.Mock).mockReset();
    (api.putCells as jest.Mock).mockImplementation(
      async (_id: string, body: { baseRevision: number }) => ({
        revision: body.baseRevision + 1,
        conflict: false,
        applied: 0,
        skipped: 0,
      })
    );
  });

  it('aplica todos los cambios como un solo paso de deshacer y los guarda', async () => {
    const { result } = renderHook(() => useColumnarPlan('p1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));

    act(() => result.current.applyFill(fillPlan(result.current.cells)));

    for (const mk of [START + 1, START + 2]) {
      expect(amountAt(result.current.cells, mk, 'debit')).toBe(10000);
      expect(amountAt(result.current.cells, mk, 'credit')).toBe(5000);
    }
    expect(result.current.canUndo).toBe(true);

    await waitFor(() => expect(api.putCells).toHaveBeenCalledTimes(1), {
      timeout: 3000,
    });
    const body = (api.putCells as jest.Mock).mock.calls[0][1];
    expect(body.baseRevision).toBe(3);
    expect(body.changes).toHaveLength(4);
    await waitFor(() => expect(result.current.saveStatus).toBe('saved'));
  });

  it('deshacer restaura cada celda con un solo paso', async () => {
    const { result } = renderHook(() => useColumnarPlan('p1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    act(() => result.current.applyFill(fillPlan(result.current.cells)));

    act(() => result.current.undo());

    for (const mk of [START + 1, START + 2]) {
      expect(amountAt(result.current.cells, mk, 'debit')).toBe(0);
      expect(amountAt(result.current.cells, mk, 'credit')).toBe(0);
    }
    expect(amountAt(result.current.cells, START, 'debit')).toBe(10000);
    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(true);
    await waitFor(() => expect(api.putCells).toHaveBeenCalledTimes(2), {
      timeout: 3000,
    });
    await waitFor(() => expect(result.current.saveStatus).toBe('saved'));
  });

  it('un plan sin cambios no crea paso de deshacer ni encola guardado', async () => {
    const { result } = renderHook(() => useColumnarPlan('p1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));

    act(() => result.current.applyFill(fillPlan(result.current.cells, [])));

    expect(result.current.canUndo).toBe(false);
    expect(result.current.pendingKeys.size).toBe(0);
    expect(api.putCells).not.toHaveBeenCalled();
  });
});
