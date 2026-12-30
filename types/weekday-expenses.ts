export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type Measure = 'total' | 'average';
export type WeekdayExpensesView = 'week' | 'calendar';

export interface PeriodRef {
  id: string;
  name: string;
  month: number;
  year: number;
} // month 0–11
export interface CountedAmount {
  count: number;
  amountCents: number;
}

export interface LargestExpense {
  id: string;
  date: string;
  description: string;
  categoryName: string;
  amountCents: number;
}
export interface WeekdayMeasure extends CountedAmount {
  hasNegative: boolean;
  largest: LargestExpense | null;
}
export interface WeekdaySummary {
  weekday: Weekday;
  occurrences: number;
  total: WeekdayMeasure;
  average: WeekdayMeasure;
}
export interface BreakdownCell {
  weekday: Weekday;
  totalCents: number;
  averageCents: number;
  occurrences: number;
}
export interface SummaryResponse {
  today: string;
  periods: PeriodRef[];
  weekdays: WeekdaySummary[];
  rows: { periodId: string; weekdays: BreakdownCell[] }[];
  notices: {
    transfers: CountedAmount;
    excluded: CountedAmount;
    outsidePeriodMonth: CountedAmount;
    outsideAverage: CountedAmount;
    outsideRowAverage: CountedAmount;
  };
}
export interface CalendarResponse {
  month: string;
  days: ({ date: string } & CountedAmount)[];
  notices: {
    transfers: CountedAmount;
    excluded: CountedAmount;
    otherMonthPeriod: CountedAmount;
  };
}
export interface ExpenseItem {
  id: string;
  date: string;
  periodName: string;
  categoryName: string;
  description: string;
  amountCents: number;
}
export interface CategoryTotal extends CountedAmount {
  categoryId: string;
  categoryName: string;
}
export interface ItemsResponse extends CountedAmount {
  /** Totals of every expense of the detail, not only those of the page. */
  categories: CategoryTotal[];
  items: ExpenseItem[];
  nextOffset: number | null;
}

type DetailScope =
  | {
      scope: 'weekday';
      weekday: Weekday;
      periodIds: string[];
      measure: 'total';
    }
  | {
      scope: 'weekday';
      weekday: Weekday;
      periodIds: string[];
      measure: 'average';
      asOf: string;
      occurrences: number;
    }
  | { scope: 'date'; date: string };

export type DetailRequest = DetailScope & {
  /** Categories left out of what was on screen. */
  excludedCategoryIds?: string[];
};

export interface CategoryRef {
  id: string;
  name: string;
}
