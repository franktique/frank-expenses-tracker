import { act, renderHook, waitFor } from '@testing-library/react';
import { useColumnarPlan } from '@/hooks/use-columnar-plan';
import * as api from '@/lib/columnar-plan/api-client';

jest.mock('@/lib/columnar-plan/api-client', () => ({
  ...jest.requireActual('@/lib/columnar-plan/api-client'),
  fetchPlan: jest.fn(),
  putCells: jest.fn(),
  postMonths: jest.fn(),
}));

const ROW = '11111111-1111-4111-8111-111111111111';
const detail = {
  plan: {
    id: 'p1',
    name: 'Plan',
    startMonthKey: 2027 * 12,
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
      section: 'income',
      name: 'Salario',
      categoryId: null,
      categoryDeleted: false,
      subgroupId: null,
      displayOrder: 0,
      isHidden: false,
    },
  ],
  cells: [],
};

describe('useColumnarPlan reload / estructural', () => {
  beforeEach(() => {
    (api.fetchPlan as jest.Mock).mockResolvedValue(detail);
    (api.putCells as jest.Mock).mockReset();
  });

  it('reload no descarta ediciones pendientes si el guardado falla (T120a)', async () => {
    const { result } = renderHook(() => useColumnarPlan('p1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    (api.putCells as jest.Mock).mockRejectedValue(
      Object.assign(new Error('offline'), { status: 0 })
    );
    act(() => result.current.setCell(ROW, 2027 * 12, 'debit', 500));
    const fetchCalls = (api.fetchPlan as jest.Mock).mock.calls.length;
    await act(async () => {
      await result.current.reload();
    });
    expect((api.fetchPlan as jest.Mock).mock.calls.length).toBe(fetchCalls);
    expect(result.current.pendingKeys.size).toBe(1);
    expect(result.current.actionError).toMatch(/sin guardar/);
  });

  it('una edición durante un cambio estructural no genera falso conflicto ni baja la revisión (T115)', async () => {
    const { result } = renderHook(() => useColumnarPlan('p1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    let finishMonths: (v: unknown) => void = () => {};
    (api.postMonths as jest.Mock).mockReturnValue(
      new Promise((r) => (finishMonths = r))
    );
    (api.putCells as jest.Mock).mockImplementation(
      async (_id: string, body: { baseRevision: number }) => ({
        revision: body.baseRevision + 1,
        conflict: false,
        applied: 1,
        skipped: 0,
      })
    );
    let structuralDone: Promise<unknown> = Promise.resolve();
    act(() => {
      structuralDone = result.current.addMonth();
    });
    await waitFor(() => expect(api.postMonths).toHaveBeenCalled());
    act(() => result.current.setCell(ROW, 2027 * 12, 'debit', 700));
    await act(async () => {
      await new Promise((r) => setTimeout(r, 600));
    });
    // La edición espera a que termine la petición estructural.
    expect(api.putCells).not.toHaveBeenCalled();
    await act(async () => {
      finishMonths({
        revision: 4,
        conflict: false,
        plan: { ...detail.plan, monthCount: 4, revision: 4 },
      });
      await structuralDone;
    });
    await waitFor(() => expect(api.putCells).toHaveBeenCalled());
    expect((api.putCells as jest.Mock).mock.calls[0][1].baseRevision).toBe(4);
    expect(result.current.conflict).toBe(false);
  });
});
