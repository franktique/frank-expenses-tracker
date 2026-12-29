import type { Measure, WeekdayExpensesView } from '@/types/weekday-expenses';

export interface StoredState {
  version: 1;
  view: WeekdayExpensesView;
  measure: Measure;
  selectionMode: 'follow' | 'custom';
  /** Only used in `custom`. */
  periodIds: string[];
  /** Last period shown while following. */
  followedPeriodId: string | null;
  /** `null` places the calendar according to the selection. */
  calendarMonth: string | null;
}

export const INITIAL_STATE: StoredState = {
  version: 1,
  view: 'week',
  measure: 'total',
  selectionMode: 'follow',
  periodIds: [],
  followedPeriodId: null,
  calendarMonth: null,
};

const KEY_PREFIX = 'budget-tracker-weekday-expenses';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/**
 * Split view panels are same-origin iframes that share `sessionStorage`, so
 * each one is told apart by its position, which survives a reload.
 */
export function storageKey(win: Window = window): string {
  if (win.parent === win) return `${KEY_PREFIX}:main`;
  const { frames } = win.parent;
  let index = 0;
  while (index < frames.length && frames[index] !== win) index++;
  return `${KEY_PREFIX}:panel-${index}`;
}

const isId = (value: unknown) => typeof value === 'string' && UUID.test(value);

function isStoredState(value: unknown): value is StoredState {
  if (typeof value !== 'object' || value === null) return false;
  const state = value as Record<string, unknown>;
  return (
    state.version === 1 &&
    (state.view === 'week' || state.view === 'calendar') &&
    (state.measure === 'total' || state.measure === 'average') &&
    (state.selectionMode === 'follow' || state.selectionMode === 'custom') &&
    Array.isArray(state.periodIds) &&
    state.periodIds.every(isId) &&
    (state.followedPeriodId === null || isId(state.followedPeriodId)) &&
    (state.calendarMonth === null ||
      (typeof state.calendarMonth === 'string' &&
        MONTH.test(state.calendarMonth)))
  );
}

export function parseState(raw: string | null): StoredState {
  if (raw === null) return INITIAL_STATE;
  try {
    const value: unknown = JSON.parse(raw);
    return isStoredState(value) ? value : INITIAL_STATE;
  } catch {
    return INITIAL_STATE;
  }
}

export function readState(key: string): StoredState {
  try {
    return parseState(window.sessionStorage.getItem(key));
  } catch {
    return INITIAL_STATE;
  }
}

export function writeState(key: string, state: StoredState): void {
  try {
    window.sessionStorage.setItem(key, JSON.stringify(state));
  } catch {
    // Without storage the state only lasts while the view is mounted.
  }
}
