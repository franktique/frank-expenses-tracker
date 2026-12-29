'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { itemsUrl } from '@/lib/weekday-expenses/api-client';
import type { DetailRequest, ItemsResponse } from '@/types/weekday-expenses';

export type ExpenseItems =
  | { status: 'loading' }
  | { status: 'error'; retry: () => void }
  | {
      status: 'success';
      /** Every page received so far. */
      data: ItemsResponse;
      more: 'idle' | 'loading' | 'error';
      loadMore: () => void;
    };

interface State {
  key: string;
  data: ItemsResponse | null;
  failed: boolean;
  more: 'idle' | 'loading' | 'error';
}

async function fetchPage(
  url: string,
  signal: AbortSignal
): Promise<ItemsResponse> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as ItemsResponse;
}

/**
 * Pages of the expenses behind a detail. If the number or the sum differ
 * between pages the data changed, so it starts over from the first one.
 */
export function useExpenseItems(request: DetailRequest | null): ExpenseItems {
  const url = request ? itemsUrl(request, 0) : null;
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State | null>(null);
  const controller = useRef<AbortController | null>(null);
  const loadingMore = useRef(false);
  const key = `${attempt} ${url}`;

  const restart = useCallback(() => setAttempt((n) => n + 1), []);

  useEffect(() => {
    if (url === null) return;
    const current = new AbortController();
    controller.current = current;
    loadingMore.current = false;

    fetchPage(url, current.signal).then(
      (data) => {
        if (current.signal.aborted) return;
        setState({ key, data, failed: false, more: 'idle' });
      },
      () => {
        if (current.signal.aborted) return;
        setState({ key, data: null, failed: true, more: 'idle' });
      }
    );

    return () => {
      current.abort();
      setState(null);
    };
  }, [url, key]);

  if (url === null || state === null || state.key !== key) {
    return { status: 'loading' };
  }
  if (state.failed || !state.data) return { status: 'error', retry: restart };

  const { data, more } = state;

  const loadMore = async () => {
    const signal = controller.current?.signal;
    if (!request || !signal || data.nextOffset === null) return;
    if (loadingMore.current) return;
    loadingMore.current = true;
    setState({ ...state, more: 'loading' });

    try {
      const page = await fetchPage(itemsUrl(request, data.nextOffset), signal);
      if (signal.aborted) return;
      if (page.count !== data.count || page.amountCents !== data.amountCents) {
        restart();
        return;
      }
      const known = new Set(data.items.map((item) => item.id));
      const added = page.items.filter((item) => !known.has(item.id));
      setState({
        ...state,
        data: { ...page, items: [...data.items, ...added] },
        more: 'idle',
      });
    } catch {
      if (!signal.aborted) setState({ ...state, more: 'error' });
    }
    loadingMore.current = false;
  };

  return { status: 'success', data, more, loadMore };
}
