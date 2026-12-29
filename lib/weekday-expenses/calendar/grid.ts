import {
  capitalizeFirst,
  daysOfMonth,
  formatMonth,
  WEEKDAY_NAMES,
  weekdayOf,
} from '@/lib/weekday-expenses/dates';
import {
  highlightedIndexes,
  joinNames,
} from '@/lib/weekday-expenses/highlight';
import { centsToPesos, formatPesos } from '@/lib/weekday-expenses/money';
import type { CalendarResponse, Weekday } from '@/types/weekday-expenses';

const WEEKDAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 7];

export interface CalendarDay {
  date: string;
  day: number;
  amountCents: number;
  count: number;
  /** Share of the largest date of the month, from 0 to 1. */
  intensity: number;
}

export interface CalendarColumn {
  weekday: Weekday;
  totalCents: number;
  highlighted: boolean;
}

export interface MonthGrid {
  month: string;
  /** Monday to Sunday; `null` outside the month. */
  weeks: (CalendarDay | null)[][];
  columns: CalendarColumn[];
  totalCents: number;
  count: number;
}

const sum = (values: number[]) => values.reduce((total, n) => total + n, 0);

export function buildMonthGrid(
  month: string,
  days: CalendarResponse['days']
): MonthGrid {
  const byDate = new Map(days.map((entry) => [entry.date, entry]));
  const entries = daysOfMonth(month).map((date) => ({
    date,
    amountCents: byDate.get(date)?.amountCents ?? 0,
    count: byDate.get(date)?.count ?? 0,
  }));
  const maxCents = Math.max(0, ...entries.map((entry) => entry.amountCents));

  const dates: CalendarDay[] = entries.map((entry, index) => ({
    ...entry,
    day: index + 1,
    intensity:
      centsToPesos(entry.amountCents) > 0 ? entry.amountCents / maxCents : 0,
  }));

  const cells: (CalendarDay | null)[] = [
    ...Array<null>(weekdayOf(dates[0].date) - 1).fill(null),
    ...dates,
  ];
  while (cells.length % 7 !== 0) cells.push(null);
  const weeks = Array.from({ length: cells.length / 7 }, (_, i) =>
    cells.slice(i * 7, i * 7 + 7)
  );

  const totals = WEEKDAYS.map((_, column) =>
    sum(weeks.map((week) => week[column]?.amountCents ?? 0))
  );
  const highlighted = highlightedIndexes(totals.map(centsToPesos));

  return {
    month,
    weeks,
    columns: WEEKDAYS.map((weekday, index) => ({
      weekday,
      totalCents: totals[index],
      highlighted: highlighted.includes(index),
    })),
    totalCents: sum(totals),
    count: sum(dates.map((date) => date.count)),
  };
}

export function calendarPhrase(grid: MonthGrid): string {
  const month = formatMonth(grid.month);
  if (grid.count === 0) return `No hay gastos confirmados en ${month}`;

  const top = grid.columns.filter((column) => column.highlighted);
  if (top.length === 0) return 'Ningún día tiene un gasto mayor que cero';

  const names = joinNames(top.map((column) => WEEKDAY_NAMES[column.weekday]));
  const money = formatPesos(centsToPesos(top[0].totalCents));
  const subject =
    top.length === 1
      ? `el ${names} es el día`
      : `${names} empatan como los días`;
  return `${capitalizeFirst(`en ${month}`)}, ${subject} en que más gastaste: ${money} en total`;
}
