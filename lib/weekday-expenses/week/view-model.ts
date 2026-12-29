import {
  capitalizeFirst,
  WEEKDAY_NAMES,
  WEEKDAY_PLURALS,
} from '@/lib/weekday-expenses/dates';
import {
  highlightedIndexes,
  joinNames,
} from '@/lib/weekday-expenses/highlight';
import {
  averagePesos,
  centsToPesos,
  formatPesos,
  formatShare,
} from '@/lib/weekday-expenses/money';
import {
  outsideAverageNotice,
  outsidePeriodMonthNotice,
  transfersNotice,
  excludedCategoriesNotice,
} from '@/lib/weekday-expenses/notices';
import type {
  Measure,
  SummaryResponse,
  Weekday,
  WeekdaySummary,
} from '@/types/weekday-expenses';

export const NO_AVERAGE = 'Sin promedio';

export interface WeekdayRow {
  weekday: Weekday;
  name: string;
  occurrences: number;
  /** Amount in the measure, or "Sin promedio". */
  amount: string;
  /** Share of the total, or times the day occurs when averaging. */
  secondary: string | null;
  /** Length of the bar against the longest one, from 0 to 1. */
  barRatio: number;
  highlighted: boolean;
  largestLine: string | null;
  accessibleName: string;
}

export interface WeekViewModel {
  phrase: string;
  days: WeekdayRow[];
  notices: string[];
}

const valueInPesos = (day: WeekdaySummary, measure: Measure) =>
  measure === 'total'
    ? centsToPesos(day.total.amountCents)
    : averagePesos(day.average.amountCents, day.occurrences);

const occurrencesText = ({ weekday, occurrences }: WeekdaySummary) =>
  `${occurrences} ${
    occurrences === 1 ? WEEKDAY_NAMES[weekday] : WEEKDAY_PLURALS[weekday]
  }`;

function largestLine(day: WeekdaySummary, measure: Measure): string | null {
  const { largest, amountCents, hasNegative } = day[measure];
  if (!largest) return null;
  const name = largest.description || largest.categoryName;
  const line = `Gasto más grande: ${name}, ${formatPesos(
    centsToPesos(largest.amountCents)
  )}`;
  if (hasNegative) return line;
  const verb = measure === 'total' ? 'gastado' : 'promediado';
  return `${line} (${formatShare(largest.amountCents, amountCents)} de lo ${verb} los ${WEEKDAY_PLURALS[day.weekday]})`;
}

function phraseFor(
  weekdays: WeekdaySummary[],
  measure: Measure,
  values: (number | null)[],
  highlighted: number[]
): string {
  if (weekdays.every((day) => day.total.count === 0)) {
    return 'No hay gastos confirmados en los periodos elegidos';
  }
  if (measure === 'average') {
    if (weekdays.every((day) => day.occurrences === 0)) {
      return 'Aún no hay fechas transcurridas en los periodos elegidos, así que no hay promedio';
    }
    if (weekdays.every((day) => day.average.count === 0)) {
      return 'No hay gastos para promediar en las fechas transcurridas';
    }
  }
  if (highlighted.length === 0) {
    return 'Ningún día tiene un gasto mayor que cero';
  }

  const names = highlighted.map(
    (index) => WEEKDAY_NAMES[weekdays[index].weekday]
  );
  const money = formatPesos(values[highlighted[0]] as number);
  const verb = measure === 'total' ? 'gastaste' : 'gastas en promedio';

  if (names.length === 1) {
    const unit = measure === 'total' ? 'en total' : `por ${names[0]}`;
    return `El ${names[0]} es el día en que más ${verb}: ${money} ${unit}`;
  }
  const unit = measure === 'total' ? 'en total' : 'por día';
  return `${capitalizeFirst(joinNames(names))} empatan como los días en que más ${verb}: ${money} ${unit}`;
}

export function buildWeekViewModel(
  summary: SummaryResponse,
  measure: Measure
): WeekViewModel {
  const { weekdays, notices } = summary;
  const values = weekdays.map((day) => valueInPesos(day, measure));
  const highlighted = highlightedIndexes(values);
  const max = highlighted.length ? (values[highlighted[0]] as number) : 0;

  const totalCents = weekdays.reduce(
    (sum, day) => sum + day.total.amountCents,
    0
  );
  const showShare =
    measure === 'total' &&
    totalCents > 0 &&
    weekdays.every((day) => day.total.amountCents >= 0);

  const days = weekdays.map((day, index): WeekdayRow => {
    const value = values[index];
    const isHighlighted = highlighted.includes(index);
    const name = capitalizeFirst(WEEKDAY_NAMES[day.weekday]);
    const amount = value === null ? NO_AVERAGE : formatPesos(value);
    const share = showShare
      ? formatShare(day.total.amountCents, totalCents)
      : null;
    const secondary =
      measure === 'total'
        ? share
        : value === null
          ? null
          : occurrencesText(day);
    const line = isHighlighted ? largestLine(day, measure) : null;

    // The name repeats the visible text in its order, so that asking for what
    // is read on screen finds the button; what is only spoken goes after it.
    const visible = [
      name,
      isHighlighted ? 'mayor gasto' : null,
      value === null ? NO_AVERAGE.toLowerCase() : amount,
      secondary,
    ]
      .filter(Boolean)
      .join(', ');
    let unit: string | null = null;
    if (share) unit = `${share} del total`;
    if (measure === 'average' && value !== null) unit = 'en promedio';
    let spoken: string;
    if (line) {
      spoken = [visible, line, unit && capitalizeFirst(unit)]
        .filter(Boolean)
        .join('. ');
    } else if (share) {
      // The share closes the visible text: its unit just continues it.
      spoken = `${visible} del total`;
    } else {
      spoken = [visible, unit].filter(Boolean).join(', ');
    }

    return {
      weekday: day.weekday,
      name,
      occurrences: day.occurrences,
      amount,
      secondary,
      barRatio: value !== null && value > 0 && max > 0 ? value / max : 0,
      highlighted: isHighlighted,
      largestLine: line,
      accessibleName: `${spoken}. Ver gastos`,
    };
  });

  return {
    phrase: phraseFor(weekdays, measure, values, highlighted),
    days,
    notices: [
      transfersNotice(notices.transfers),
      excludedCategoriesNotice(notices.excluded),
      outsidePeriodMonthNotice(notices.outsidePeriodMonth),
      measure === 'average'
        ? outsideAverageNotice(notices.outsideAverage)
        : null,
    ].filter((notice): notice is string => notice !== null),
  };
}
