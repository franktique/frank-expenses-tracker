import { act, renderHook, waitFor } from '@testing-library/react';
import { useColumnarPlan } from '@/hooks/use-columnar-plan';
import * as api from '@/lib/columnar-plan/api-client';
import { cellKey } from '@/lib/columnar-plan/cell-key';

jest.mock('@/lib/columnar-plan/api-client', () => ({
  ...jest.requireActual('@/lib/columnar-plan/api-client'),
  fetchPlan: jest.fn(),
  putCells: jest.fn(),
}));

const START = 2027 * 12;
const EXISTING = '22222222-2222-4222-8222-222222222222';
const NEW_ROW = '44444444-4444-4444-8444-444444444444';
const CAT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const CAT_NEW = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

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
      id: EXISTING,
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
    { rowId: EXISTING, monthKey: START, paymentType: 'debit', amount: '100' },
    { rowId: EXISTING, monthKey: START, paymentType: 'credit', amount: '50' },
  ],
};

const PRELOAD = {
  label: 'Precargar',
  createRows: [
    {
      id: NEW_ROW,
      section: 'expense' as const,
      categoryId: CAT_NEW,
      name: 'Gimnasio',
    },
  ],
  changes: [
    {
      rowId: EXISTING,
      monthKey: START,
      paymentType: 'debit' as const,
      before: 10000,
      after: 20000,
    },
    {
      rowId: EXISTING,
      monthKey: START,
      paymentType: 'credit' as const,
      before: 5000,
      after: 0,
    },
    {
      rowId: NEW_ROW,
      monthKey: START,
      paymentType: 'credit' as const,
      before: 0,
      after: 9000,
    },
  ],
};

const amountAt = (
  cells: ReadonlyMap<string, number>,
  rowId: string,
  paymentType: 'debit' | 'credit'
) => cells.get(cellKey(rowId, START, paymentType)) ?? 0;

describe('useColumnarPlan precarga', () => {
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

  it('aplica la precarga con un solo PUT /cells con createRows y un solo paso de deshacer', async () => {
    const { result } = renderHook(() => useColumnarPlan('p1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.canUndo).toBe(false);

    let ok = false;
    await act(async () => {
      ok = await result.current.preload(PRELOAD);
    });

    expect(ok).toBe(true);
    expect(api.putCells).toHaveBeenCalledTimes(1);
    expect((api.putCells as jest.Mock).mock.calls[0]).toEqual([
      'p1',
      {
        baseRevision: 3,
        changes: [
          {
            rowId: EXISTING,
            monthKey: START,
            paymentType: 'debit',
            amount: '200',
          },
          {
            rowId: EXISTING,
            monthKey: START,
            paymentType: 'credit',
            amount: '0',
          },
          {
            rowId: NEW_ROW,
            monthKey: START,
            paymentType: 'credit',
            amount: '90',
          },
        ],
        createRows: [{ id: NEW_ROW, section: 'expense', categoryId: CAT_NEW }],
      },
    ]);
    expect(result.current.rows.map((r) => r.id)).toEqual([EXISTING, NEW_ROW]);
    expect(amountAt(result.current.cells, EXISTING, 'debit')).toBe(20000);
    expect(amountAt(result.current.cells, EXISTING, 'credit')).toBe(0);
    expect(amountAt(result.current.cells, NEW_ROW, 'credit')).toBe(9000);
    expect(amountAt(result.current.cells, NEW_ROW, 'debit')).toBe(0);
    expect(result.current.canUndo).toBe(true);
  });

  it('deshacer restaura cada subcolumna en un solo paso', async () => {
    const { result } = renderHook(() => useColumnarPlan('p1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    await act(async () => {
      await result.current.preload(PRELOAD);
    });

    act(() => result.current.undo());

    expect(result.current.canUndo).toBe(false);
    expect(result.current.canRedo).toBe(true);
    expect(amountAt(result.current.cells, EXISTING, 'debit')).toBe(10000);
    expect(amountAt(result.current.cells, EXISTING, 'credit')).toBe(5000);
    expect(amountAt(result.current.cells, NEW_ROW, 'credit')).toBe(0);
    // La fila creada no se elimina al deshacer.
    expect(result.current.rows.map((r) => r.id)).toEqual([EXISTING, NEW_ROW]);

    await waitFor(() => expect(api.putCells).toHaveBeenCalledTimes(2), {
      timeout: 3000,
    });
    const undoBody = (api.putCells as jest.Mock).mock.calls[1][1];
    expect(undoBody.baseRevision).toBe(4);
    expect(undoBody.createRows).toBeUndefined();
    expect(
      [...undoBody.changes].sort(
        (a: { rowId: string; paymentType: string }, b) =>
          (a.rowId + a.paymentType).localeCompare(b.rowId + b.paymentType)
      )
    ).toEqual([
      {
        rowId: EXISTING,
        monthKey: START,
        paymentType: 'credit',
        amount: '50',
      },
      {
        rowId: EXISTING,
        monthKey: START,
        paymentType: 'debit',
        amount: '100',
      },
      { rowId: NEW_ROW, monthKey: START, paymentType: 'credit', amount: '0' },
    ]);
  });

  it('una precarga sin cambios ni filas nuevas no llama a la API ni crea paso', async () => {
    const { result } = renderHook(() => useColumnarPlan('p1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    let ok = false;
    await act(async () => {
      ok = await result.current.preload({
        label: 'Precargar',
        changes: [],
        createRows: [],
      });
    });
    expect(ok).toBe(true);
    expect(api.putCells).not.toHaveBeenCalled();
    expect(result.current.canUndo).toBe(false);
  });
});

it('conserva los retiros de ahorro al cargar el plan', async () => {
  (api.fetchPlan as jest.Mock).mockResolvedValue({
    ...detail,
    cells: [
      {
        rowId: EXISTING,
        monthKey: START,
        paymentType: 'debit',
        amount: '-500000.5',
      },
    ],
  });
  const { result } = renderHook(() => useColumnarPlan('p1'));
  await waitFor(() => expect(result.current.status).toBe('ready'));
  expect(Array.from(result.current.cells.entries())).toEqual([
    [cellKey(EXISTING, START, 'debit'), -50000050],
  ]);
});
