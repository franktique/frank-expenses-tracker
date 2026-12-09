/**
 * Client-side, per-instance period selection.
 *
 * The period a browser tab works on lives in sessionStorage (scoped to the
 * tab; a duplicated tab inherits a copy, which is fine) and is sent to the
 * API as the `X-Period-Id` header on every same-origin `/api/` request. The
 * global `periods.is_open` flag is only the default used when the tab has no
 * selection yet — choosing a period never writes it.
 *
 * The selected id is stored under its own key, separate from the cached
 * period object in ActivePeriodStorage, because that cache expires after 24h
 * and a long-lived tab must not silently jump back to the default period.
 */

import type { Period } from '@/types/funds';

export const PERIOD_HEADER = 'X-Period-Id';
const SELECTED_PERIOD_KEY = 'budget_tracker_selected_period_id';

/** Period as seen by this client: is_open/isOpen = selected in this tab. */
export type LocalPeriod = Period & { is_default?: boolean };

export function getSelectedPeriodId(): string | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.sessionStorage.getItem(SELECTED_PERIOD_KEY) || null;
  } catch {
    return null;
  }
}

export function setSelectedPeriodId(id: string | null): void {
  try {
    if (typeof window === 'undefined') return;
    if (id) {
      window.sessionStorage.setItem(SELECTED_PERIOD_KEY, id);
    } else {
      window.sessionStorage.removeItem(SELECTED_PERIOD_KEY);
    }
  } catch {
    // Storage unavailable (private mode, quota): the tab then follows the
    // server default on each load, which is the pre-existing behavior.
  }
}

/**
 * Apply this tab's selection to a period list straight from /api/periods.
 *
 * - `is_default` keeps the server's is_open flag.
 * - `is_open`/`isOpen` are rewritten to mean "selected in this tab", so
 *   existing UI that marks the active period keeps working unchanged.
 * - Without a valid selection the default period is adopted and persisted,
 *   so later default changes made from other instances do not move this tab.
 */
export function applyLocalPeriodSelection(rawPeriods: any[]): {
  periods: LocalPeriod[];
  activePeriod: LocalPeriod | null;
} {
  const withDefault = rawPeriods.map((p) => ({
    ...p,
    is_default: Boolean(p.is_default ?? (p.is_open || p.isOpen)),
  }));

  const selectedId = getSelectedPeriodId();
  let active =
    (selectedId && withDefault.find((p) => p.id === selectedId)) ||
    withDefault.find((p) => p.is_default) ||
    null;

  if (active && active.id !== selectedId) {
    setSelectedPeriodId(active.id);
  } else if (!active && selectedId) {
    setSelectedPeriodId(null);
  }

  const periods: LocalPeriod[] = withDefault.map((p) => {
    const isActive = active !== null && p.id === active.id;
    return { ...p, is_open: isActive, isOpen: isActive };
  });
  active = active ? periods.find((p) => p.id === active!.id) || null : null;

  return { periods, activePeriod: active };
}

function isSameOriginApiUrl(url: string): boolean {
  if (url.startsWith('/api/')) return true;
  try {
    const parsed = new URL(url, window.location.href);
    return (
      parsed.origin === window.location.origin &&
      parsed.pathname.startsWith('/api/')
    );
  } catch {
    return false;
  }
}

let fetchPatched = false;

/**
 * Wrap window.fetch once so every same-origin /api/ call carries the tab's
 * X-Period-Id. Done globally instead of per call site because the app has
 * hundreds of raw fetch calls; an explicit header set by the caller wins.
 */
export function installPeriodHeaderFetch(): void {
  if (fetchPatched || typeof window === 'undefined' || !window.fetch) return;
  fetchPatched = true;

  const originalFetch = window.fetch.bind(window);

  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    try {
      const periodId = getSelectedPeriodId();
      const isRequest =
        typeof Request !== 'undefined' && input instanceof Request;
      const url =
        typeof input === 'string'
          ? input
          : input instanceof URL
            ? input.href
            : (input as Request).url;

      if (periodId && isSameOriginApiUrl(url)) {
        const headers = new Headers(
          init?.headers ?? (isRequest ? (input as Request).headers : undefined)
        );
        if (!headers.has(PERIOD_HEADER)) {
          headers.set(PERIOD_HEADER, periodId);
          return originalFetch(input, { ...init, headers });
        }
      }
    } catch {
      // Never break a request because of the header injection.
    }
    return originalFetch(input, init);
  };
}
