/**
 * @jest-environment node
 */
import { buildSummary } from '../build-summary';
import type { SummaryGroup } from '../queries';
import type {
  PeriodRef,
  Weekday,
  WeekdayMeasure,
} from '@/types/weekday-expenses';

jest.mock('@/lib/db', () => ({ sql: jest.fn() }));

const period = (
  id: string,
  name: string,
  month: number,
  year: number
): PeriodRef => ({ id, name, month, year });

const august = period('p-aug', 'Agosto 2026', 7, 2026);
const september = period('p-sep', 'Septiembre 2026', 8, 2026);

const group = (
  periodId: string,
  date: string,
  amountCents: number,
  extra: Partial<SummaryGroup> = {}
): SummaryGroup => ({
  periodId,
  date,
  isTransfer: false,
  isExcluded: false,
  count: 1,
  amountCents,
  hasNegative: amountCents < 0,
  largest: {
    id: `${periodId}-${date}`,
    date,
    description: 'Mercado',
    categoryName: 'Hogar',
    amountCents,
  },
  ...extra,
});

const empty: WeekdayMeasure = {
  count: 0,
  amountCents: 0,
  hasNegative: false,
  largest: null,
};
const one = (item: SummaryGroup): WeekdayMeasure => ({
  count: 1,
  amountCents: item.amountCents,
  hasNegative: item.hasNegative,
  largest: item.largest,
});
const none = { count: 0, amountCents: 0 };

const weekdays: Weekday[] = [1, 2, 3, 4, 5, 6, 7];

/** Seven cells from `[total, average, occurrences]` per weekday. */
const cells = (values: [number, number, number][]) =>
  values.map(([totalCents, averageCents, occurrences], i) => ({
    weekday: weekdays[i],
    totalCents,
    averageCents,
    occurrences,
  }));

describe('buildSummary', () => {
  it('returns seven empty days and an empty row for a period without expenses', () => {
    // August 2026 starts on Saturday and has 31 days.
    const occurrences = [5, 4, 4, 4, 4, 5, 5];

    expect(
      buildSummary({ periods: [august], groups: [], today: '2026-12-28' })
    ).toEqual({
      today: '2026-12-28',
      periods: [august],
      weekdays: weekdays.map((weekday, i) => ({
        weekday,
        occurrences: occurrences[i],
        total: empty,
        average: empty,
      })),
      rows: [
        {
          periodId: 'p-aug',
          weekdays: cells(occurrences.map((n) => [0, 0, n])),
        },
      ],
      notices: {
        transfers: none,
        excluded: { count: 0, amountCents: 0 },
        outsidePeriodMonth: none,
        outsideAverage: none,
        outsideRowAverage: none,
      },
    });
  });

  it('returns nothing to compare without periods', () => {
    expect(
      buildSummary({ periods: [], groups: [], today: '2026-12-28' })
    ).toEqual({
      today: '2026-12-28',
      periods: [],
      weekdays: weekdays.map((weekday) => ({
        weekday,
        occurrences: 0,
        total: empty,
        average: empty,
      })),
      rows: [],
      notices: {
        transfers: none,
        excluded: { count: 0, amountCents: 0 },
        outsidePeriodMonth: none,
        outsideAverage: none,
        outsideRowAverage: none,
      },
    });
  });

  it('keeps a crossed date in the grouped average but out of both rows', () => {
    // Monday 31 August, recorded in September.
    const crossed = group('p-sep', '2026-08-31', 5000000);
    const result = buildSummary({
      periods: [september, august],
      groups: [crossed],
      today: '2026-12-28',
    });

    expect(result.periods).toEqual([august, september]);
    expect(result.weekdays[0]).toEqual({
      weekday: 1,
      occurrences: 9,
      total: one(crossed),
      average: one(crossed),
    });
    expect(result.rows).toEqual([
      {
        periodId: 'p-aug',
        weekdays: cells([
          [0, 0, 5],
          [0, 0, 4],
          [0, 0, 4],
          [0, 0, 4],
          [0, 0, 4],
          [0, 0, 5],
          [0, 0, 5],
        ]),
      },
      {
        periodId: 'p-sep',
        weekdays: cells([
          [5000000, 0, 4],
          [0, 0, 5],
          [0, 0, 5],
          [0, 0, 4],
          [0, 0, 4],
          [0, 0, 4],
          [0, 0, 4],
        ]),
      },
    ]);
    expect(result.notices).toEqual({
      transfers: none,
      excluded: { count: 0, amountCents: 0 },
      outsidePeriodMonth: { count: 1, amountCents: 5000000 },
      outsideAverage: none,
      outsideRowAverage: { count: 1, amountCents: 5000000 },
    });
  });

  it('counts the dates of two periods of the same month once', () => {
    const twin = period('p-twin', 'Agosto 2026', 7, 2026);
    const first = group('p-aug', '2026-08-03', 100);
    const second = group('p-twin', '2026-08-03', 300);
    const result = buildSummary({
      periods: [twin, august],
      groups: [first, second],
      today: '2026-12-28',
    });

    expect(result.periods).toEqual([august, twin]);
    const monday: WeekdayMeasure = {
      count: 2,
      amountCents: 400,
      hasNegative: false,
      largest: second.largest,
    };
    expect(result.weekdays[0]).toEqual({
      weekday: 1,
      occurrences: 5,
      total: monday,
      average: monday,
    });
    expect(result.rows.map((row) => [row.periodId, row.weekdays[0]])).toEqual([
      [
        'p-aug',
        { weekday: 1, totalCents: 100, averageCents: 100, occurrences: 5 },
      ],
      [
        'p-twin',
        { weekday: 1, totalCents: 300, averageCents: 300, occurrences: 5 },
      ],
    ]);
  });

  it('leaves future dates in the total and out of the average', () => {
    // Today is Monday 3 August: that week has no Tuesday yet.
    const past = group('p-aug', '2026-08-03', 100);
    const future = group('p-aug', '2026-08-04', 700);
    const result = buildSummary({
      periods: [august],
      groups: [past, future],
      today: '2026-08-03',
    });

    expect(result.weekdays.slice(0, 2)).toEqual([
      { weekday: 1, occurrences: 1, total: one(past), average: one(past) },
      { weekday: 2, occurrences: 0, total: one(future), average: empty },
    ]);
    expect(result.rows).toEqual([
      {
        periodId: 'p-aug',
        weekdays: cells([
          [100, 100, 1],
          [700, 0, 0],
          [0, 0, 0],
          [0, 0, 0],
          [0, 0, 0],
          [0, 0, 1],
          [0, 0, 1],
        ]),
      },
    ]);
    expect(result.notices).toEqual({
      transfers: none,
      excluded: { count: 0, amountCents: 0 },
      outsidePeriodMonth: none,
      outsideAverage: { count: 1, amountCents: 700 },
      outsideRowAverage: { count: 1, amountCents: 700 },
    });
  });

  it('gives no occurrences to a period that has not started', () => {
    const result = buildSummary({
      periods: [september],
      groups: [],
      today: '2026-08-31',
    });

    expect(result.weekdays.map((day) => day.occurrences)).toEqual([
      0, 0, 0, 0, 0, 0, 0,
    ]);
    expect(result.rows).toEqual([
      {
        periodId: 'p-sep',
        weekdays: cells(Array.from({ length: 7 }, () => [0, 0, 0])),
      },
    ]);
  });

  it('counts the 29th of a leap February', () => {
    const february = period('p-feb', 'Febrero 2028', 1, 2028);
    // February 2028 starts and ends on Tuesday.
    expect(
      buildSummary({
        periods: [february],
        groups: [],
        today: '2028-12-31',
      }).weekdays.map((day) => day.occurrences)
    ).toEqual([4, 5, 4, 4, 4, 4, 4]);
  });

  it('adds negative amounts and flags the day', () => {
    const spent = group('p-aug', '2026-08-03', 100);
    const refund = group('p-aug', '2026-08-10', -500);
    const result = buildSummary({
      periods: [august],
      groups: [refund, spent],
      today: '2026-12-28',
    });

    const monday: WeekdayMeasure = {
      count: 2,
      amountCents: -400,
      hasNegative: true,
      largest: spent.largest,
    };
    expect(result.weekdays[0]).toEqual({
      weekday: 1,
      occurrences: 5,
      total: monday,
      average: monday,
    });
  });

  it('only reports transfers in the notice', () => {
    const transfer = group('p-aug', '2026-09-01', 2000000, {
      isTransfer: true,
      count: 2,
    });
    const input = { periods: [august], today: '2026-12-28' };

    expect(buildSummary({ ...input, groups: [transfer] })).toEqual({
      ...buildSummary({ ...input, groups: [] }),
      notices: {
        transfers: { count: 2, amountCents: 2000000 },
        excluded: { count: 0, amountCents: 0 },
        outsidePeriodMonth: none,
        outsideAverage: none,
        outsideRowAverage: none,
      },
    });
  });

  it.each([
    ['the higher amount', ['2026-08-03', 'b', 200], ['2026-08-10', 'a', 100]],
    ['the later date', ['2026-08-10', 'b', 100], ['2026-08-03', 'a', 100]],
    ['the lower id', ['2026-08-03', 'a', 100], ['2026-08-03', 'b', 100]],
  ] as const)('picks as largest %s', (_, winner, loser) => {
    const make = ([date, id, cents]: readonly [string, string, number]) =>
      group('p-aug', date, cents, {
        largest: {
          id,
          date,
          description: id,
          categoryName: 'Hogar',
          amountCents: cents,
        },
      });

    for (const groups of [
      [make(winner), make(loser)],
      [make(loser), make(winner)],
    ]) {
      const result = buildSummary({
        periods: [august],
        groups,
        today: '2026-12-28',
      });
      expect(result.weekdays[0].total.largest).toEqual(make(winner).largest);
    }
  });

  it('makes the rows add up to the grouped total', () => {
    const result = buildSummary({
      periods: [august, september],
      groups: [
        group('p-aug', '2026-08-07', 101),
        group('p-sep', '2026-08-28', 202),
        group('p-sep', '2026-09-04', 303),
        group('p-aug', '2027-01-01', 404),
      ],
      today: '2026-12-28',
    });

    expect(result.weekdays[4].total.amountCents).toBe(1010);
    expect(
      result.rows.reduce((sum, row) => sum + row.weekdays[4].totalCents, 0)
    ).toBe(1010);
  });

  it('fails when a sum is no longer an exact number of cents', () => {
    expect(() =>
      buildSummary({
        periods: [august],
        groups: [
          group('p-aug', '2026-08-03', Number.MAX_SAFE_INTEGER),
          group('p-aug', '2026-08-10', 1),
        ],
        today: '2026-12-28',
      })
    ).toThrow(new RangeError('Amount in cents is not a safe integer'));
  });
});

describe('buildSummary with excluded categories', () => {
  it('answers as if they did not exist, except for the notice', () => {
    const today = '2026-12-31';
    const kept = [group('p-aug', '2026-08-03', 100)];

    const result = buildSummary({
      periods: [august],
      today,
      groups: [
        ...kept,
        group('p-aug', '2026-08-03', 5000, { isExcluded: true, count: 2 }),
        group('p-aug', '2026-09-01', 300, { isExcluded: true }),
        group('p-aug', '2026-08-04', 900, {
          isExcluded: true,
          isTransfer: true,
        }),
      ],
    });

    const without = buildSummary({ periods: [august], today, groups: kept });
    expect(result).toEqual({
      ...without,
      notices: {
        ...without.notices,
        transfers: { count: 1, amountCents: 900 },
        excluded: { count: 3, amountCents: 5300 },
      },
    });
  });
});
