import { renderHook, act, waitFor } from '@testing-library/react';
import { usePaymentCompletions } from '../use-payment-completions';

const mockToast = jest.fn();
jest.mock('@/components/ui/use-toast', () => ({
  useToast: () => ({ toast: mockToast }),
}));

const PERIOD = 'period-1';

type Deferred = {
  resolve: (r: Partial<Response>) => void;
  reject: (e: unknown) => void;
};

let pending: Deferred[];
const fetchMock = jest.fn();

beforeEach(() => {
  pending = [];
  mockToast.mockReset();
  fetchMock.mockReset();
  fetchMock.mockImplementation(
    () =>
      new Promise((resolve, reject) => {
        pending.push({ resolve, reject });
      })
  );
  global.fetch = fetchMock as unknown as typeof fetch;
});

const ok = { ok: true, json: async () => ({}) };
const fail = (error?: string) => ({
  ok: false,
  json: async () => (error ? { error } : {}),
});

describe('usePaymentCompletions', () => {
  it('marks optimistically before the fetch resolves and sends the body', async () => {
    const { result } = renderHook(() => usePaymentCompletions([], PERIOD));
    act(() => result.current.setCompleted('a', true));
    expect(result.current.completedIds.has('a')).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/dashboard/payment-completions');
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body)).toEqual({
      category_id: 'a',
      period_id: PERIOD,
      completed: true,
    });
    await act(async () => pending[0].resolve(ok));
    expect(result.current.completedIds.has('a')).toBe(true);
  });

  it('reverts and toasts on a non-ok response', async () => {
    const { result } = renderHook(() => usePaymentCompletions([], PERIOD));
    act(() => result.current.setCompleted('a', true));
    await act(async () => pending[0].resolve(fail('Falló el servidor')));
    expect(result.current.completedIds.has('a')).toBe(false);
    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({
        variant: 'destructive',
        title: 'No se pudo guardar el pago completado',
        description: 'Falló el servidor',
      })
    );
  });

  it('reverts and toasts with the fallback description on network error', async () => {
    const { result } = renderHook(() => usePaymentCompletions([], PERIOD));
    act(() => result.current.setCompleted('a', true));
    await act(async () => pending[0].reject(new Error('network')));
    expect(result.current.completedIds.has('a')).toBe(false);
    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({
        variant: 'destructive',
        description: 'Revisa tu conexión e inténtalo de nuevo',
      })
    );
  });

  it('last click wins when the first response is late', async () => {
    const { result } = renderHook(() => usePaymentCompletions([], PERIOD));
    act(() => result.current.setCompleted('a', true));
    act(() => result.current.setCompleted('a', false));
    await act(async () => pending[1].resolve(ok));
    await act(async () => pending[0].resolve(ok));
    expect(result.current.completedIds.has('a')).toBe(false);
  });

  it('resets state when periodId changes and ignores late responses', async () => {
    const { result, rerender } = renderHook(
      ({ ids, period }) => usePaymentCompletions(ids, period),
      { initialProps: { ids: ['a'], period: 'p1' } }
    );
    act(() => result.current.setCompleted('b', true));
    rerender({ ids: ['c'], period: 'p2' });
    await waitFor(() =>
      expect([...result.current.completedIds]).toEqual(['c'])
    );
    await act(async () => pending[0].resolve(fail('x')));
    expect([...result.current.completedIds]).toEqual(['c']);
  });

  it('ignores a late successful response from the previous period', async () => {
    const { result, rerender } = renderHook(
      ({ ids, period }) => usePaymentCompletions(ids, period),
      { initialProps: { ids: ['a'], period: 'p1' } }
    );
    act(() => result.current.setCompleted('b', true));
    rerender({ ids: ['c'], period: 'p2' });
    await waitFor(() =>
      expect([...result.current.completedIds]).toEqual(['c'])
    );
    await act(async () => pending[0].resolve(ok));
    expect([...result.current.completedIds]).toEqual(['c']);
    expect(mockToast).not.toHaveBeenCalled();
  });

  it('ignores a late response for the same category after the period change', async () => {
    const { result, rerender } = renderHook(
      ({ ids, period }) => usePaymentCompletions(ids, period),
      { initialProps: { ids: [] as string[], period: 'p1' } }
    );
    act(() => result.current.setCompleted('x', true));
    rerender({ ids: ['x'], period: 'p2' });
    await waitFor(() =>
      expect(result.current.completedIds.has('x')).toBe(true)
    );
    await act(async () => pending[0].resolve(fail('boom')));
    expect(result.current.completedIds.has('x')).toBe(true);
  });

  it('lets new-period requests proceed after the reset', async () => {
    const { result, rerender } = renderHook(
      ({ ids, period }) => usePaymentCompletions(ids, period),
      { initialProps: { ids: [] as string[], period: 'p1' } }
    );
    act(() => result.current.setCompleted('a', true));
    rerender({ ids: [], period: 'p2' });
    await waitFor(() => expect(result.current.completedIds.size).toBe(0));
    act(() => result.current.setCompleted('a', true));
    expect(result.current.completedIds.has('a')).toBe(true);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).period_id).toBe('p2');
    await act(async () => pending[0].resolve(fail('late')));
    expect(result.current.completedIds.has('a')).toBe(true);
    await act(async () => pending[1].resolve(ok));
    expect(result.current.completedIds.has('a')).toBe(true);
  });

  it('keeps the optimistic value on same-period refetch with PUT in flight', async () => {
    const { result, rerender } = renderHook(
      ({ ids }) => usePaymentCompletions(ids, PERIOD),
      { initialProps: { ids: [] as string[] } }
    );
    act(() => result.current.setCompleted('a', true));
    rerender({ ids: [] });
    rerender({ ids: ['z'] });
    await waitFor(() =>
      expect(result.current.completedIds.has('z')).toBe(true)
    );
    expect(result.current.completedIds.has('a')).toBe(true);
    await act(async () => pending[0].resolve(ok));
    expect(result.current.completedIds.has('a')).toBe(true);
  });

  it('does not reset when initialIds is a new array with the same content', async () => {
    const { result, rerender } = renderHook(
      ({ ids }) => usePaymentCompletions(ids, PERIOD),
      { initialProps: { ids: ['a', 'b'] } }
    );
    act(() => result.current.setCompleted('c', true));
    rerender({ ids: ['b', 'a'] });
    expect(result.current.completedIds.has('c')).toBe(true);
  });

  it('does nothing when periodId is undefined', () => {
    const { result } = renderHook(() =>
      usePaymentCompletions(undefined, undefined)
    );
    act(() => result.current.setCompleted('a', true));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(result.current.completedIds.size).toBe(0);
  });
});
