import { act, renderHook, waitFor } from '@testing-library/react';
import { useColumnarPlan } from '@/hooks/use-columnar-plan';
import * as api from '@/lib/columnar-plan/api-client';

jest.mock('@/lib/columnar-plan/api-client', () => ({
  ...jest.requireActual('@/lib/columnar-plan/api-client'),
  fetchPlan: jest.fn(),
  patchPlan: jest.fn(),
}));

const detail = {
  plan: {
    id: 'p1',
    name: 'Plan',
    startMonthKey: 2027 * 12,
    monthCount: 24,
    updatedAt: '',
    initialBalance: '0',
    viewState: { collapsedYears: [2027, 1999] },
    revision: 3,
  },
  subgroups: [],
  rows: [],
  cells: [],
};

describe('useColumnarPlan viewState', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    (api.fetchPlan as jest.Mock).mockResolvedValue(detail);
    (api.patchPlan as jest.Mock).mockResolvedValue({ plan: detail.plan });
  });
  afterEach(() => jest.useRealTimers());

  it('sanea el viewState cargado y guarda con debounce de 500 ms sin baseRevision', async () => {
    const { result } = renderHook(() => useColumnarPlan('p1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.viewState).toEqual({ collapsedYears: [2027] });

    act(() => result.current.updateViewState({ collapsedYears: [] }));
    act(() =>
      result.current.updateViewState({ collapsedSections: ['expense'] })
    );
    expect(api.patchPlan).not.toHaveBeenCalled();
    act(() => {
      jest.advanceTimersByTime(499);
    });
    expect(api.patchPlan).not.toHaveBeenCalled();
    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(api.patchPlan).toHaveBeenCalledTimes(1);
    expect(api.patchPlan).toHaveBeenCalledWith('p1', {
      viewState: { collapsedSections: ['expense'] },
    });
    expect(result.current.viewState.collapsedSections).toEqual(['expense']);
  });

  it('reload envía el viewState pendiente antes de recargar (T120b)', async () => {
    const { result } = renderHook(() => useColumnarPlan('p1'));
    await waitFor(() => expect(result.current.status).toBe('ready'));
    act(() =>
      result.current.updateViewState({ collapsedSections: ['saving'] })
    );
    expect(api.patchPlan).not.toHaveBeenCalled();
    await act(async () => {
      await result.current.reload();
    });
    expect(api.patchPlan).toHaveBeenCalledWith('p1', {
      viewState: { collapsedSections: ['saving'] },
    });
    const patchOrder = (api.patchPlan as jest.Mock).mock.invocationCallOrder[0];
    const fetchOrder = (api.fetchPlan as jest.Mock).mock.invocationCallOrder[1];
    expect(patchOrder).toBeLessThan(fetchOrder);
  });
});
