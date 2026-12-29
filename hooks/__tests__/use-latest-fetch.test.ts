import { act, renderHook, waitFor } from '@testing-library/react';
import { useLatestFetch } from '@/hooks/use-latest-fetch';
import {
  installFetchDouble,
  type FetchDouble,
} from '@/lib/weekday-expenses/__tests__/fetch-double';

let http: FetchDouble;

beforeEach(() => {
  http = installFetchDouble();
});

afterEach(() => {
  http.restore();
});

// Keeps every state the hook returned, including the ones between renders.
function renderFetch(initial: string | null) {
  const states: unknown[] = [];
  const view = renderHook(
    ({ url }) => {
      const state = useLatestFetch<{ n: number }>(url);
      states.push({
        url,
        status: state.status,
        ...(state.status === 'success' ? { data: state.data } : {}),
      });
      return state;
    },
    { initialProps: { url: initial } }
  );
  return { ...view, states };
}

const retryOf = (state: ReturnType<typeof useLatestFetch>) => {
  if (state.status !== 'error') throw new Error('Expected an error state');
  return state.retry;
};

describe('useLatestFetch', () => {
  it('stays idle without a URL', () => {
    const { result } = renderFetch(null);

    expect(result.current).toEqual({ status: 'idle' });
    expect(http.calls).toEqual([]);
  });

  it('loads and then exposes the response', async () => {
    const { result } = renderFetch('/a');
    expect(result.current).toEqual({ status: 'loading' });

    await http.resolve('/a', { n: 1 });

    expect(result.current).toEqual({ status: 'success', data: { n: 1 } });
    expect(http.calls).toEqual(['/a']);
  });

  it.each([
    ['a response that is not 2xx', 500],
    ['a network failure', undefined],
  ])('reports %s as an error', async (_case, status) => {
    const { result } = renderFetch('/a');

    await http.fail('/a', status);

    expect(result.current).toEqual({
      status: 'error',
      retry: expect.any(Function),
    });
  });

  it('reports an unreadable body as an error', async () => {
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: () => Promise.reject(new SyntaxError('Unexpected token')),
    });
    const { result } = renderFetch('/a');

    await waitFor(() => expect(result.current.status).toBe('error'));
  });

  it('asks again when retrying', async () => {
    const { result } = renderFetch('/a');
    await http.fail('/a');

    act(() => retryOf(result.current)());
    expect(result.current).toEqual({ status: 'loading' });

    await http.resolve('/a', { n: 2 });
    expect(result.current).toEqual({ status: 'success', data: { n: 2 } });
    expect(http.calls).toEqual(['/a', '/a']);
  });

  it('aborts the previous request and ignores its answer', async () => {
    const { result, rerender } = renderFetch('/a');

    rerender({ url: '/b' });
    expect(http.aborted).toEqual(['/a']);

    await http.resolve('/b', { n: 2 });
    await http.resolve('/a', { n: 1 });

    expect(result.current).toEqual({ status: 'success', data: { n: 2 } });
  });

  it('never shows the data of another URL', async () => {
    const { rerender, states } = renderFetch('/a');
    await http.resolve('/a', { n: 1 });
    states.length = 0;

    rerender({ url: '/b' });
    rerender({ url: '/a' });

    expect(states).not.toHaveLength(0);
    expect(states).toEqual(
      states.map((state) => ({
        url: (state as { url: string }).url,
        status: 'loading',
      }))
    );
    expect(http.calls).toEqual(['/a', '/b', '/a']);
  });

  it('goes back to idle and aborts when the URL disappears', () => {
    const { result, rerender } = renderFetch('/a');

    rerender({ url: null });

    expect(result.current).toEqual({ status: 'idle' });
    expect(http.aborted).toEqual(['/a']);
  });

  it('aborts when unmounted', () => {
    const { unmount } = renderFetch('/a');

    unmount();

    expect(http.aborted).toEqual(['/a']);
  });
});
