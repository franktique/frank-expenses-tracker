'use client';

import { useCallback, useEffect, useState } from 'react';

export type LatestFetch<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'error'; retry: () => void }
  | { status: 'success'; data: T };

type Settled<T> = { key: string } & (
  | { status: 'error' }
  | { status: 'success'; data: T }
);

/**
 * GET of `url` that only ever exposes the answer to the current URL. A `null`
 * URL is idle. Non 2xx, unreadable JSON and network failures are errors;
 * aborting is not.
 */
export function useLatestFetch<T>(url: string | null): LatestFetch<T> {
  const [attempt, setAttempt] = useState(0);
  const [settled, setSettled] = useState<Settled<T> | null>(null);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  const key = url === null ? null : `${attempt} ${url}`;

  useEffect(() => {
    if (url === null || key === null) return;
    const controller = new AbortController();
    const load = async () => {
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const data = (await response.json()) as T;
        if (!controller.signal.aborted) {
          setSettled({ key, status: 'success', data });
        }
      } catch {
        if (!controller.signal.aborted) {
          setSettled({ key, status: 'error' });
        }
      }
    };
    load();
    return () => {
      controller.abort();
      // Coming back to this URL must load again, not show what it had.
      setSettled(null);
    };
  }, [url, key]);

  if (url === null) return { status: 'idle' };
  if (settled === null || settled.key !== key) return { status: 'loading' };
  if (settled.status === 'error') return { status: 'error', retry };
  return { status: 'success', data: settled.data };
}
