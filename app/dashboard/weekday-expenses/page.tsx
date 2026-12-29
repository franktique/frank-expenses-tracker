'use client';

import { useMemo } from 'react';
import { LoadState } from '@/components/weekday-expenses/shared/load-state';
import { WeekdayExpensesView } from '@/components/weekday-expenses/weekday-expenses-view';
import { useBudget } from '@/context/budget-context';
import { colombiaToday } from '@/lib/weekday-expenses/dates';
import { reloadPage } from './reload-page';

export default function WeekdayExpensesPage() {
  const {
    categories,
    periods,
    activePeriod,
    dataLoaded,
    isLoading,
    isDbInitialized,
    refreshData,
  } = useBudget();

  const periodRefs = useMemo(
    () =>
      (periods ?? []).map(({ id, name, month, year }) => ({
        id,
        name,
        month,
        year,
      })),
    [periods]
  );

  const categoryRefs = useMemo(
    () => (categories ?? []).map(({ id, name }) => ({ id, name })),
    [categories]
  );

  // An error of another operation must not hide data that did load.
  if (!dataLoaded) {
    return (
      <div lang="es" className="mx-auto w-[60rem] max-w-full px-3 sm:px-0">
        {isLoading ? (
          <LoadState status="loading" />
        ) : (
          <LoadState
            status="error"
            // Without an initialised database a refresh does nothing.
            onRetry={() => {
              if (isDbInitialized) refreshData();
              else reloadPage();
            }}
          />
        )}
      </div>
    );
  }

  return (
    <WeekdayExpensesView
      periods={periodRefs}
      activePeriodId={activePeriod?.id ?? null}
      periodsReady={dataLoaded}
      today={colombiaToday(new Date())}
      categories={categoryRefs}
    />
  );
}
