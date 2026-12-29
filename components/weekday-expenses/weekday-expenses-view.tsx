'use client';

import { useState } from 'react';
import { CalendarView } from '@/components/weekday-expenses/calendar/calendar-view';
import { ExpenseDetailDialog } from '@/components/weekday-expenses/detail/expense-detail-dialog';
import { PeriodSelector } from '@/components/weekday-expenses/selection/period-selector';
import { WeekView } from '@/components/weekday-expenses/week/week-view';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { useWeekdayExpensesState } from '@/hooks/use-weekday-expenses-state';
import type {
  DetailRequest,
  Measure,
  PeriodRef,
  WeekdayExpensesView as View,
} from '@/types/weekday-expenses';

export interface WeekdayExpensesViewProps {
  periods: PeriodRef[];
  activePeriodId: string | null;
  periodsReady: boolean;
  today: string;
}

const VIEWS: [View, string][] = [
  ['week', '7 días'],
  ['calendar', 'Calendario'],
];

const MEASURES: [Measure, string][] = [
  ['total', 'Total'],
  ['average', 'Promedio'],
];

function Switch<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: [T, string][];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      size="sm"
      aria-label={label}
      value={value}
      // Pressing the active item would leave none; it stays instead.
      onValueChange={(next) => {
        if (next) onChange(next as T);
      }}
    >
      {options.map(([option, text]) => (
        <ToggleGroupItem
          key={option}
          value={option}
          className="hover:bg-muted hover:text-foreground data-[state=on]:bg-foreground data-[state=on]:text-background"
        >
          {text}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}

export function WeekdayExpensesView({
  periods,
  activePeriodId,
  periodsReady,
  today,
}: WeekdayExpensesViewProps) {
  const state = useWeekdayExpensesState({
    periods,
    activePeriodId,
    periodsReady,
    today,
  });
  const { view, measure, periodIds, month } = state;

  // A detail belongs to what was on screen when it was opened.
  const screenKey = [view, measure, month, ...periodIds].join('|');
  const [detail, setDetail] = useState<{
    request: DetailRequest;
    screenKey: string;
  } | null>(null);
  if (detail && detail.screenKey !== screenKey) setDetail(null);
  const openDetail = (request: DetailRequest) =>
    setDetail({ request, screenKey });

  const week = () => {
    if (periods.length === 0) return <p>Aún no hay periodos creados</p>;
    return (
      <>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <PeriodSelector
            periods={periods}
            selectedIds={periodIds}
            activePeriodId={activePeriodId}
            onChange={state.setPeriodIds}
            onFollowActive={state.followActivePeriod}
          />
          <Switch
            label="Medida"
            options={MEASURES}
            value={measure}
            onChange={state.setMeasure}
          />
        </div>
        <WeekView
          periodIds={periodIds}
          measure={measure}
          onOpenDetail={openDetail}
        />
      </>
    );
  };

  return (
    // The tab layout shrinks to what it contains, so the width is stated: it
    // would otherwise change with the view. It is the one that fits the seven
    // columns of the comparison by period.
    <div
      lang="es"
      className="mx-auto w-[60rem] max-w-full space-y-4 px-3 sm:px-0"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Gastos por día de la semana</h1>
          <p className="text-sm text-muted-foreground">
            Gasto real confirmado, no presupuesto
          </p>
        </div>
        {state.ready && (
          <Switch
            label="Vista"
            options={VIEWS}
            value={view}
            onChange={state.setView}
          />
        )}
      </div>
      {state.ready &&
        (view === 'week' ? (
          week()
        ) : (
          <CalendarView
            month={month}
            onMonthChange={state.setMonth}
            onOpenDetail={openDetail}
          />
        ))}
      {/* Always mounted: it gives the focus back when it closes. */}
      <ExpenseDetailDialog
        request={detail?.screenKey === screenKey ? detail.request : null}
        onClose={() => setDetail(null)}
      />
    </div>
  );
}
