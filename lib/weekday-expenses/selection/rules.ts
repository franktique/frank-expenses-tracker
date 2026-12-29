import { periodMonthKey } from '@/lib/weekday-expenses/dates';
import type { PeriodRef } from '@/types/weekday-expenses';

export type YearState = 'all' | 'some' | 'none';

export interface YearGroup {
  year: number;
  periods: PeriodRef[];
}

const compareText = (a: string, b: string) => a.localeCompare(b, 'es');

const byMonth = (a: PeriodRef, b: PeriodRef) =>
  compareText(periodMonthKey(a), periodMonthKey(b)) ||
  compareText(a.name, b.name) ||
  compareText(a.id, b.id);

/**
 * The most recent period that is not in a future month, or the nearest future
 * one. Among periods of the same month, the first by name and then id.
 */
function currentPeriodOf(
  periods: PeriodRef[],
  today: string
): PeriodRef | null {
  if (periods.length === 0) return null;
  const sorted = [...periods].sort(byMonth);
  const currentMonth = today.slice(0, 7);
  const past = sorted.filter((p) => periodMonthKey(p) <= currentMonth);
  if (past.length === 0) return sorted[0];
  const latest = periodMonthKey(past[past.length - 1]);
  return past.find((p) => periodMonthKey(p) === latest) ?? null;
}

/** The period shown while the selection follows the active one. */
export function followedPeriodIdFor(
  periods: PeriodRef[],
  activePeriodId: string | null,
  today: string
): string | null {
  if (periods.some((p) => p.id === activePeriodId)) return activePeriodId;
  return currentPeriodOf(periods, today)?.id ?? null;
}

export function calendarMonthFor(selected: PeriodRef[], today: string): string {
  const period = currentPeriodOf(selected, today);
  return period ? periodMonthKey(period) : today.slice(0, 7);
}

/** Newest year first, each with its periods in chronological order. */
export function groupByYear(periods: PeriodRef[]): YearGroup[] {
  const sorted = [...periods].sort(byMonth);
  const years = Array.from(new Set(sorted.map((p) => p.year))).reverse();
  return years.map((year) => ({
    year,
    periods: sorted.filter((p) => p.year === year),
  }));
}

export function yearState(
  yearPeriods: PeriodRef[],
  selectedIds: string[]
): YearState {
  const chosen = yearPeriods.filter((p) => selectedIds.includes(p.id)).length;
  if (chosen === 0) return 'none';
  return chosen === yearPeriods.length ? 'all' : 'some';
}

export function setPeriod(
  selectedIds: string[],
  id: string,
  checked: boolean
): string[] {
  if (!checked) return selectedIds.filter((selected) => selected !== id);
  return selectedIds.includes(id) ? selectedIds : [...selectedIds, id];
}

export function setYear(
  selectedIds: string[],
  yearPeriods: PeriodRef[],
  checked: boolean
): string[] {
  return yearPeriods.reduce(
    (ids, period) => setPeriod(ids, period.id, checked),
    selectedIds
  );
}

export function summarizeSelection(
  periods: PeriodRef[],
  selectedIds: string[]
): string {
  const selected = periods.filter((p) => selectedIds.includes(p.id));
  if (selected.length === 0) return 'Ningún periodo';
  if (selected.length === 1) return selected[0].name;

  const { year } = selected[0];
  const wholeYear =
    selected.every((p) => p.year === year) &&
    selected.length === periods.filter((p) => p.year === year).length;
  const count = `${selected.length} periodos`;
  return wholeYear ? `${year} · ${count}` : count;
}
