import { followedPeriodIdFor } from '@/lib/weekday-expenses/selection/rules';
import type { StoredState } from '@/lib/weekday-expenses/selection/storage';
import type { PeriodRef } from '@/types/weekday-expenses';

export interface PeriodContext {
  periods: PeriodRef[];
  activePeriodId: string | null;
  today: string;
}

export function followActive(
  state: StoredState,
  { periods, activePeriodId, today }: PeriodContext
): StoredState {
  return {
    ...state,
    selectionMode: 'follow',
    periodIds: [],
    followedPeriodId: followedPeriodIdFor(periods, activePeriodId, today),
    calendarMonth: null,
  };
}

export function choosePeriods(state: StoredState, ids: string[]): StoredState {
  return {
    ...state,
    selectionMode: 'custom',
    periodIds: Array.from(new Set(ids)),
    calendarMonth: null,
  };
}

/**
 * Brings the state up to date with the loaded periods. Returns the same object
 * when nothing changes.
 */
export function reconcile(
  state: StoredState,
  context: PeriodContext
): StoredState {
  const { periods, activePeriodId, today } = context;

  if (state.selectionMode === 'follow') {
    const followed = followedPeriodIdFor(periods, activePeriodId, today);
    return followed === state.followedPeriodId
      ? state
      : followActive(state, context);
  }

  const existing = state.periodIds.filter((id) =>
    periods.some((p) => p.id === id)
  );
  if (existing.length === state.periodIds.length) return state;
  return existing.length === 0
    ? followActive(state, context)
    : choosePeriods(state, existing);
}

export function selectedPeriodIds(state: StoredState): string[] {
  if (state.selectionMode === 'custom') return state.periodIds;
  return state.followedPeriodId ? [state.followedPeriodId] : [];
}
