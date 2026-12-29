/**
 * @jest-environment node
 */
import { buildCalendar } from '../build-calendar';
import type { CalendarGroup } from '../queries';

jest.mock('@/lib/db', () => ({ sql: jest.fn() }));

const group = (
  date: string,
  amountCents: number,
  extra: Partial<CalendarGroup> = {}
): CalendarGroup => ({
  date,
  isTransfer: false,
  isExcluded: false,
  periodMonth: { month: 7, year: 2026 },
  count: 1,
  amountCents,
  ...extra,
});

describe('buildCalendar', () => {
  it('returns no days and empty notices without expenses', () => {
    expect(buildCalendar('2026-08', [])).toEqual({
      month: '2026-08',
      days: [],
      notices: {
        transfers: { count: 0, amountCents: 0 },
        excluded: { count: 0, amountCents: 0 },
        otherMonthPeriod: { count: 0, amountCents: 0 },
      },
    });
  });

  it('adds each date in order and reports other months and transfers', () => {
    expect(
      buildCalendar('2026-08', [
        group('2026-08-31', 5000000, {
          periodMonth: { month: 8, year: 2026 },
        }),
        group('2026-08-31', 100, { count: 2 }),
        group('2026-08-02', 300, { periodMonth: { month: 7, year: 2025 } }),
        group('2026-08-05', 900, {
          isTransfer: true,
          periodMonth: { month: 8, year: 2026 },
        }),
      ])
    ).toEqual({
      month: '2026-08',
      days: [
        { date: '2026-08-02', count: 1, amountCents: 300 },
        { date: '2026-08-31', count: 3, amountCents: 5000100 },
      ],
      notices: {
        transfers: { count: 1, amountCents: 900 },
        excluded: { count: 0, amountCents: 0 },
        otherMonthPeriod: { count: 2, amountCents: 5000300 },
      },
    });
  });
});

describe('buildCalendar with excluded categories', () => {
  it('leaves them out of the dates and reports them, transfers apart', () => {
    const result = buildCalendar('2026-08', [
      group('2026-08-03', 100),
      group('2026-08-03', 700, {
        isExcluded: true,
        count: 2,
        periodMonth: { month: 8, year: 2026 },
      }),
      group('2026-08-04', 900, { isExcluded: true, isTransfer: true }),
    ]);

    expect(result).toEqual({
      month: '2026-08',
      days: [{ date: '2026-08-03', count: 1, amountCents: 100 }],
      notices: {
        transfers: { count: 1, amountCents: 900 },
        excluded: { count: 2, amountCents: 700 },
        otherMonthPeriod: { count: 0, amountCents: 0 },
      },
    });
  });
});
