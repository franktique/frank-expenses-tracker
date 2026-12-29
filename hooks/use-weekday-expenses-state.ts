'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { calendarMonthFor } from '@/lib/weekday-expenses/selection/rules';
import {
  INITIAL_STATE,
  readState,
  storageKey,
  writeState,
  type StoredState,
} from '@/lib/weekday-expenses/selection/storage';
import {
  choosePeriods,
  followActive,
  reconcile,
  selectedPeriodIds,
} from '@/lib/weekday-expenses/selection/transitions';
import type {
  Measure,
  PeriodRef,
  WeekdayExpensesView,
} from '@/types/weekday-expenses';

export interface WeekdayExpensesState {
  /** Stored state read and periods loaded. */
  ready: boolean;
  view: WeekdayExpensesView;
  measure: Measure;
  /** Effective selection; same reference while its content is the same. */
  periodIds: string[];
  /** Effective calendar month, `YYYY-MM`. */
  month: string;
  setView(view: WeekdayExpensesView): void;
  setMeasure(measure: Measure): void;
  setPeriodIds(ids: string[]): void;
  followActivePeriod(): void;
  setMonth(month: string): void;
}

export function useWeekdayExpensesState({
  periods,
  activePeriodId,
  periodsReady,
  today,
}: {
  periods: PeriodRef[];
  activePeriodId: string | null;
  periodsReady: boolean;
  today: string;
}): WeekdayExpensesState {
  const key = useRef<string | null>(null);
  // `null` until read: the server render has no access to the storage.
  const [stored, setStored] = useState<StoredState | null>(null);

  useEffect(() => {
    key.current ??= storageKey();
    setStored(readState(key.current));
  }, []);

  const context = { periods, activePeriodId, today };
  const latest = useRef(context);
  latest.current = context;

  const ready = stored !== null && periodsReady;
  // Applied while rendering so that no frame shows an outdated selection.
  const state = ready ? reconcile(stored, context) : (stored ?? INITIAL_STATE);

  useEffect(() => {
    if (!ready || key.current === null) return;
    if (state !== stored) setStored(state);
    writeState(key.current, state);
  }, [ready, state, stored]);

  const readyRef = useRef(ready);
  readyRef.current = ready;

  const update = useCallback((change: (state: StoredState) => StoredState) => {
    if (!readyRef.current) return;
    setStored((previous) =>
      previous === null ? previous : change(reconcile(previous, latest.current))
    );
  }, []);

  const setters = useMemo(
    () => ({
      setView: (view: WeekdayExpensesView) => update((s) => ({ ...s, view })),
      setMeasure: (measure: Measure) => update((s) => ({ ...s, measure })),
      setPeriodIds: (ids: string[]) => update((s) => choosePeriods(s, ids)),
      followActivePeriod: () => update((s) => followActive(s, latest.current)),
      setMonth: (calendarMonth: string) =>
        update((s) => ({ ...s, calendarMonth })),
    }),
    [update]
  );

  const selection = ready ? selectedPeriodIds(state).join(',') : '';
  const periodIds = useMemo(
    () => (selection ? selection.split(',') : []),
    [selection]
  );

  return {
    ready,
    view: state.view,
    measure: state.measure,
    periodIds,
    month:
      state.calendarMonth ??
      calendarMonthFor(
        periods.filter((p) => periodIds.includes(p.id)),
        today
      ),
    ...setters,
  };
}
