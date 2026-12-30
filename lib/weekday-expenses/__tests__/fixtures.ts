// Shared responses for interface tests. "Today" is 2026-12-28.
import type {
  CalendarResponse,
  ExpenseItem,
  ItemsResponse,
  LargestExpense,
  PeriodRef,
  SummaryResponse,
  Weekday,
  WeekdayMeasure,
  WeekdaySummary,
} from '@/types/weekday-expenses';

/** Two years, in `year, month, name, id` order. */
export const periods: PeriodRef[] = [
  {
    id: '11111111-1111-4111-8111-111111111111',
    name: 'Noviembre 2025',
    month: 10,
    year: 2025,
  },
  {
    id: '22222222-2222-4222-8222-222222222222',
    name: 'Diciembre 2025',
    month: 11,
    year: 2025,
  },
  {
    id: '33333333-3333-4333-8333-333333333333',
    name: 'Agosto 2026',
    month: 7,
    year: 2026,
  },
  {
    id: '44444444-4444-4444-8444-444444444444',
    name: 'Septiembre 2026',
    month: 8,
    year: 2026,
  },
  {
    id: '55555555-5555-4555-8555-555555555555',
    name: 'Diciembre 2026',
    month: 11,
    year: 2026,
  },
];

const [, , august, , december] = periods;

const empty: WeekdayMeasure = {
  count: 0,
  amountCents: 0,
  hasNegative: false,
  largest: null,
};

const largest = (
  id: string,
  date: string,
  description: string,
  categoryName: string,
  amountCents: number
): LargestExpense => ({
  id,
  date,
  description,
  categoryName,
  amountCents,
});

const measure = (
  count: number,
  amountCents: number,
  top: LargestExpense,
  hasNegative = false
): WeekdayMeasure => ({ count, amountCents, hasNegative, largest: top });

const rent = largest('e2', '2026-08-10', 'Arriendo', 'Hogar', 5000000);
const dinner = largest('e3', '2026-08-07', 'Cena', 'Comida', 6000000);
const utilities = largest('e5', '2026-12-02', 'Servicios', 'Hogar', 2500000);
const booking = largest('e7', '2026-12-31', 'Reserva', 'Viajes', 1000000);

const day = (
  weekday: Weekday,
  occurrences: number,
  total: WeekdayMeasure = empty,
  average: WeekdayMeasure = total
): WeekdaySummary => ({ weekday, occurrences, total, average });

/**
 * August and December 2026. Monday and Friday tie in total but not in
 * average; Wednesday has a refund (negative amount); Thursday only has a
 * future expense; one Friday expense is dated outside its period's month.
 */
export const summaryResponse: SummaryResponse = {
  today: '2026-12-28',
  periods: [august, december],
  weekdays: [
    day(1, 9, measure(2, 9000000, rent)),
    day(2, 8),
    day(3, 8, measure(2, 2000000, utilities, true)),
    day(4, 8, measure(1, 1000000, booking), empty),
    day(5, 8, measure(2, 9000000, dinner), measure(1, 6000000, dinner)),
    day(6, 9),
    day(7, 9),
  ],
  rows: [
    {
      periodId: august.id,
      weekdays: [
        {
          weekday: 1,
          totalCents: 9000000,
          averageCents: 9000000,
          occurrences: 5,
        },
        { weekday: 2, totalCents: 0, averageCents: 0, occurrences: 4 },
        { weekday: 3, totalCents: 0, averageCents: 0, occurrences: 4 },
        { weekday: 4, totalCents: 0, averageCents: 0, occurrences: 4 },
        {
          weekday: 5,
          totalCents: 9000000,
          averageCents: 6000000,
          occurrences: 4,
        },
        { weekday: 6, totalCents: 0, averageCents: 0, occurrences: 5 },
        { weekday: 7, totalCents: 0, averageCents: 0, occurrences: 5 },
      ],
    },
    {
      periodId: december.id,
      weekdays: [
        { weekday: 1, totalCents: 0, averageCents: 0, occurrences: 4 },
        { weekday: 2, totalCents: 0, averageCents: 0, occurrences: 4 },
        {
          weekday: 3,
          totalCents: 2000000,
          averageCents: 2000000,
          occurrences: 4,
        },
        { weekday: 4, totalCents: 1000000, averageCents: 0, occurrences: 4 },
        { weekday: 5, totalCents: 0, averageCents: 0, occurrences: 4 },
        { weekday: 6, totalCents: 0, averageCents: 0, occurrences: 4 },
        { weekday: 7, totalCents: 0, averageCents: 0, occurrences: 4 },
      ],
    },
  ],
  notices: {
    transfers: { count: 1, amountCents: 2000000 },
    excluded: { count: 0, amountCents: 0 },
    outsidePeriodMonth: { count: 1, amountCents: 3000000 },
    outsideAverage: { count: 2, amountCents: 4000000 },
    outsideRowAverage: { count: 2, amountCents: 4000000 },
  },
};

/** August 2026: Monday and Friday columns tie; one date is negative. */
export const calendarResponse: CalendarResponse = {
  month: '2026-08',
  days: [
    { date: '2026-08-03', amountCents: 4000000, count: 1 },
    { date: '2026-08-07', amountCents: 6000000, count: 1 },
    { date: '2026-08-10', amountCents: 5000000, count: 1 },
    { date: '2026-08-14', amountCents: 8000000, count: 2 },
    { date: '2026-08-19', amountCents: -500000, count: 1 },
    { date: '2026-08-31', amountCents: 5000000, count: 1 },
  ],
  notices: {
    transfers: { count: 1, amountCents: 2000000 },
    excluded: { count: 0, amountCents: 0 },
    otherMonthPeriod: { count: 1, amountCents: 5000000 },
  },
};

const mondays = [
  '2026-08-31',
  '2026-08-24',
  '2026-08-17',
  '2026-08-10',
  '2026-08-03',
];

// 250 Monday expenses in `date DESC, amount DESC, id ASC` order: equal amounts
// in consecutive pairs, a future date first and a refund last.
const allItems: ExpenseItem[] = Array.from({ length: 250 }, (_, i) => {
  const pair = Math.floor(i / 2);
  return {
    id: `item-${String(i).padStart(3, '0')}`,
    date: pair === 0 ? '2027-01-04' : mondays[Math.floor(i / 50)],
    periodName: 'Agosto 2026',
    categoryName: 'Hogar',
    description: `Gasto ${i + 1}`,
    amountCents: i === 249 ? -500000 : (125 - pair) * 10000,
  };
});

const allItemsCents = allItems.reduce((sum, item) => sum + item.amountCents, 0);

/** The pages of one detail: 100, 100 and 50 expenses. */
export const itemsPages: ItemsResponse[] = [0, 100, 200].map((offset) => ({
  count: allItems.length,
  amountCents: allItemsCents,
  categories: [
    {
      categoryId: '66666666-6666-4666-8666-666666666666',
      categoryName: 'Hogar',
      count: allItems.length,
      amountCents: allItemsCents,
    },
  ],
  items: allItems.slice(offset, offset + 100),
  nextOffset: offset === 200 ? null : offset + 100,
}));
