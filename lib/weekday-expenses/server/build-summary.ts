import {
  daysOfMonth,
  periodMonthKey,
  weekdayOf,
} from '@/lib/weekday-expenses/dates';
import type {
  BreakdownCell,
  LargestExpense,
  PeriodRef,
  SummaryResponse,
  Weekday,
  WeekdayMeasure,
} from '@/types/weekday-expenses';
import { addCents, addCounted } from './cents';
import type { SummaryGroup } from './queries';

const WEEKDAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 7];

const compare = <T extends string | number>(a: T, b: T) =>
  a < b ? -1 : a > b ? 1 : 0;

const emptyMeasure = (): WeekdayMeasure => ({
  count: 0,
  amountCents: 0,
  hasNegative: false,
  largest: null,
});

/** By amount, then the most recent date, then the lowest id. */
const isLarger = (a: LargestExpense, b: LargestExpense) =>
  (compare(a.amountCents, b.amountCents) ||
    compare(a.date, b.date) ||
    compare(b.id, a.id)) > 0;

function addGroup(measure: WeekdayMeasure, group: SummaryGroup): void {
  addCounted(measure, group);
  measure.hasNegative = measure.hasNegative || group.hasNegative;
  if (!measure.largest || isLarger(group.largest, measure.largest)) {
    measure.largest = group.largest;
  }
}

/** How many times each weekday appears, Monday first. */
function countWeekdays(dates: string[]): number[] {
  const counts = WEEKDAYS.map(() => 0);
  for (const date of dates) counts[weekdayOf(date) - 1]++;
  return counts;
}

export function buildSummary({
  periods,
  groups,
  today,
}: {
  periods: PeriodRef[];
  groups: SummaryGroup[];
  today: string;
}): SummaryResponse {
  const sorted = [...periods].sort(
    (a, b) =>
      compare(a.year, b.year) ||
      compare(a.month, b.month) ||
      a.name.localeCompare(b.name, 'es') ||
      compare(a.id, b.id)
  );
  const considered = new Set<string>();
  const rows = new Map<string, { month: string; weekdays: BreakdownCell[] }>();

  for (const period of sorted) {
    const month = periodMonthKey(period);
    const dates = daysOfMonth(month).filter((date) => date <= today);
    for (const date of dates) considered.add(date);
    const occurrences = countWeekdays(dates);
    rows.set(period.id, {
      month,
      weekdays: WEEKDAYS.map((weekday, i) => ({
        weekday,
        totalCents: 0,
        averageCents: 0,
        occurrences: occurrences[i],
      })),
    });
  }

  const occurrences = countWeekdays(Array.from(considered));
  const weekdays = WEEKDAYS.map((weekday, i) => ({
    weekday,
    occurrences: occurrences[i],
    total: emptyMeasure(),
    average: emptyMeasure(),
  }));
  const notices: SummaryResponse['notices'] = {
    transfers: { count: 0, amountCents: 0 },
    excluded: { count: 0, amountCents: 0 },
    outsidePeriodMonth: { count: 0, amountCents: 0 },
    outsideAverage: { count: 0, amountCents: 0 },
    outsideRowAverage: { count: 0, amountCents: 0 },
  };

  for (const group of groups) {
    const row = rows.get(group.periodId);
    if (!row) continue;
    if (group.isTransfer) {
      addCounted(notices.transfers, group);
      continue;
    }
    if (group.isExcluded) {
      addCounted(notices.excluded, group);
      continue;
    }

    const index = weekdayOf(group.date) - 1;
    const inMonth = group.date.startsWith(`${row.month}-`);
    if (!inMonth) addCounted(notices.outsidePeriodMonth, group);

    addGroup(weekdays[index].total, group);
    if (considered.has(group.date)) {
      addGroup(weekdays[index].average, group);
    } else {
      addCounted(notices.outsideAverage, group);
    }

    const cell = row.weekdays[index];
    cell.totalCents = addCents(cell.totalCents, group.amountCents);
    if (inMonth && group.date <= today) {
      cell.averageCents = addCents(cell.averageCents, group.amountCents);
    } else {
      addCounted(notices.outsideRowAverage, group);
    }
  }

  return {
    today,
    periods: sorted,
    weekdays,
    rows: sorted.map((period) => ({
      periodId: period.id,
      weekdays: rows.get(period.id)!.weekdays,
    })),
    notices,
  };
}
