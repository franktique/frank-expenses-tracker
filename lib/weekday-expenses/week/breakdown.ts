import { capitalizeFirst, WEEKDAY_NAMES } from '@/lib/weekday-expenses/dates';
import {
  highlightedIndexes,
  joinNames,
} from '@/lib/weekday-expenses/highlight';
import {
  averagePesos,
  centsToPesos,
  formatPesos,
} from '@/lib/weekday-expenses/money';
import { outsideRowAverageNotice } from '@/lib/weekday-expenses/notices';
import { NO_AVERAGE } from '@/lib/weekday-expenses/week/view-model';
import type {
  Measure,
  SummaryResponse,
  Weekday,
} from '@/types/weekday-expenses';

export interface BreakdownRow {
  periodId: string;
  name: string;
  topDays: string;
  cells: { weekday: Weekday; amount: string; highlighted: boolean }[];
}

export interface Breakdown {
  columns: string[];
  rows: BreakdownRow[];
  /** What the average rows leave out. */
  footnote: string | null;
}

const WEEKDAYS: Weekday[] = [1, 2, 3, 4, 5, 6, 7];

/** `null` with fewer than two periods: there is nothing to compare. */
export function buildBreakdown(
  summary: SummaryResponse,
  measure: Measure
): Breakdown | null {
  if (summary.rows.length < 2) return null;
  const names = new Map(summary.periods.map(({ id, name }) => [id, name]));

  return {
    columns: WEEKDAYS.map((day) => capitalizeFirst(WEEKDAY_NAMES[day])),
    rows: summary.rows.map(({ periodId, weekdays }) => {
      const values = weekdays.map((cell) =>
        measure === 'total'
          ? centsToPesos(cell.totalCents)
          : averagePesos(cell.averageCents, cell.occurrences)
      );
      const highlighted = highlightedIndexes(values);
      const top = highlighted.map(
        (index) => WEEKDAY_NAMES[weekdays[index].weekday]
      );

      return {
        periodId,
        name: names.get(periodId) ?? '',
        topDays: top.length
          ? `Mayor gasto: ${joinNames(top)}`
          : 'Sin mayor gasto',
        cells: weekdays.map(({ weekday }, index) => {
          const value = values[index];
          return {
            weekday,
            amount: value === null ? NO_AVERAGE : formatPesos(value),
            highlighted: highlighted.includes(index),
          };
        }),
      };
    }),
    footnote:
      measure === 'average'
        ? outsideRowAverageNotice(summary.notices.outsideRowAverage)
        : null,
  };
}
