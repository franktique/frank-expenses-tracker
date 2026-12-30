import { randomUUID } from 'crypto';
import { NextRequest } from 'next/server';
import { sql } from '@/lib/db';
import { GET as dashboardRoute } from '@/app/api/dashboard/route';
import { GET as calendarRoute } from '@/app/api/dashboard/weekday-expenses/calendar/route';
import { GET as itemsRoute } from '@/app/api/dashboard/weekday-expenses/items/route';
import { GET as summaryRoute } from '@/app/api/dashboard/weekday-expenses/summary/route';
import { daysOfMonth, weekdayOf } from '@/lib/weekday-expenses/dates';
import type {
  CategoryTotal,
  ExpenseItem,
  ItemsResponse,
  PeriodRef,
  SummaryResponse,
  Weekday,
} from '@/types/weekday-expenses';
import {
  cleanUp,
  createCategory,
  createExpense,
  createPeriod,
  expectOk,
  readRows,
  request,
  unusedYear,
} from './helpers';

jest.setTimeout(180_000);

const BASE = '/dashboard/weekday-expenses';

const summary = async (periodIds: string[]): Promise<SummaryResponse> =>
  expectOk(
    await summaryRoute(
      request('GET', `${BASE}/summary?periodIds=${periodIds.join(',')}`)
    ),
    'summary'
  );

const calendar = async (month: string) =>
  expectOk(
    await calendarRoute(request('GET', `${BASE}/calendar?month=${month}`)),
    'calendar'
  );

const items = async (query: string): Promise<ItemsResponse> =>
  expectOk(await itemsRoute(request('GET', `${BASE}/items?${query}`)), 'items');

const dashboardCents = async (periodId: string): Promise<number> => {
  const dashboard = await expectOk(
    await dashboardRoute(
      new NextRequest('http://test/api/dashboard', {
        headers: { 'x-period-id': periodId },
      })
    ),
    'dashboard'
  );
  return Math.round(Number(dashboard.totalExpenses) * 100);
};

const firstMonday = (month: string) =>
  daysOfMonth(month).find((date) => weekdayOf(date) === 1) as string;

const plusDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000)
    .toISOString()
    .slice(0, 10);

afterAll(cleanUp, 180_000);

// The last second of a year in Colombia, already the next year in UTC.
const NOW = '2027-01-01T04:59:59Z';
const TODAY = '2026-12-31';

describe('weekday expenses routes against the database', () => {
  // Only the date is faked: the database driver needs the real timers.
  beforeEach(() => {
    jest.useFakeTimers({
      now: new Date(NOW),
      doNotFake: [
        'hrtime',
        'nextTick',
        'performance',
        'queueMicrotask',
        'setImmediate',
        'clearImmediate',
        'setInterval',
        'clearInterval',
        'setTimeout',
        'clearTimeout',
      ],
    });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  let year: number;
  let january: PeriodRef;
  let february: PeriodRef;
  let categoryId: string;
  let categoryName: string;
  // The expenses the reads must count, leave out or set apart.
  let dates: Record<
    'monday' | 'nextMonday' | 'tuesday' | 'friday' | 'march',
    string
  >;
  let ids: Record<'market' | 'rent' | 'dinner' | 'lunch' | 'outside', string>;

  beforeAll(async () => {
    year = await unusedYear();
    january = await createPeriod('enero', 0, year);
    february = await createPeriod('febrero', 1, year);
    const category = await createCategory('hogar');
    categoryId = category.id;
    categoryName = category.name;
    const [{ id: fundId }] = await readRows<{ id: string }>(
      sql`SELECT id FROM funds WHERE name = 'Disponible'`
    );

    const monday = firstMonday(`${year}-01`);
    dates = {
      monday,
      nextMonday: plusDays(monday, 7),
      tuesday: plusDays(monday, 1),
      friday: plusDays(firstMonday(`${year}-02`), 4),
      // A Saturday of March recorded in the period of February.
      march: plusDays(firstMonday(`${year}-03`), 5),
    };
    const expense = (
      period: PeriodRef,
      date: string,
      amount: number,
      description: string,
      extra: {
        pending?: boolean;
        isVerified?: boolean;
        destinationFundId?: string;
      } = {}
    ) =>
      createExpense({
        periodId: period.id,
        categoryId: category.id,
        date,
        amount,
        description,
        ...extra,
      });

    ids = {
      market: await expense(january, dates.monday, 100.4, 'Mercado'),
      rent: await expense(january, dates.nextMonday, 100.49, 'Arriendo'),
      dinner: await expense(january, dates.tuesday, 60000, 'Cena', {
        isVerified: false,
      }),
      lunch: await expense(february, dates.friday, 50000, 'Almuerzo'),
      outside: await expense(february, dates.march, 30000, 'Cruza de mes'),
    };
    await expense(january, plusDays(monday, 2), 99000, 'Pendiente', {
      pending: true,
    });
    await expense(january, plusDays(monday, 3), 20000, 'Transferencia', {
      destinationFundId: fundId,
    });
  });

  const expectedSummary = (): SummaryResponse => {
    const none = {
      count: 0,
      amountCents: 0,
      hasNegative: false,
      largest: null,
    };
    const total = (
      count: number,
      amountCents: number,
      id: string,
      date: string,
      description: string,
      largestCents: number = amountCents
    ) => ({
      count,
      amountCents,
      hasNegative: false,
      largest: {
        id,
        date,
        description,
        categoryName,
        amountCents: largestCents,
      },
    });
    const totals = {
      1: total(2, 20089, ids.rent, dates.nextMonday, 'Arriendo', 10049),
      2: total(1, 6000000, ids.dinner, dates.tuesday, 'Cena'),
      5: total(1, 5000000, ids.lunch, dates.friday, 'Almuerzo'),
      6: total(1, 3000000, ids.outside, dates.march, 'Cruza de mes'),
    } as Record<number, ReturnType<typeof total>>;
    const weekdays: Weekday[] = [1, 2, 3, 4, 5, 6, 7];
    // Every date of the chosen year is in the future: none is averaged.
    const row = (periodId: string, cents: Record<number, number>) => ({
      periodId,
      weekdays: weekdays.map((weekday) => ({
        weekday,
        totalCents: cents[weekday] ?? 0,
        averageCents: 0,
        occurrences: 0,
      })),
    });

    return {
      today: TODAY,
      periods: [january, february],
      weekdays: weekdays.map((weekday) => ({
        weekday,
        occurrences: 0,
        total: totals[weekday] ?? none,
        average: none,
      })),
      rows: [
        row(january.id, { 1: 20089, 2: 6000000 }),
        row(february.id, { 5: 5000000, 6: 3000000 }),
      ],
      notices: {
        transfers: { count: 1, amountCents: 2000000 },
        excluded: { count: 0, amountCents: 0 },
        outsidePeriodMonth: { count: 1, amountCents: 3000000 },
        outsideAverage: { count: 5, amountCents: 14020089 },
        outsideRowAverage: { count: 5, amountCents: 14020089 },
      },
    };
  };

  it('counts confirmed spending and sets the transfers apart', async () => {
    expect(await summary([february.id, january.id])).toEqual(expectedSummary());
  });

  it('adds up to the total of the dashboard with the transfers', async () => {
    const { weekdays, notices } = await summary([january.id, february.id]);
    const spent = weekdays.reduce((sum, day) => sum + day.total.amountCents, 0);

    expect(spent + notices.transfers.amountCents).toBe(
      (await dashboardCents(january.id)) + (await dashboardCents(february.id))
    );
    expect(spent).toBe(14020089);
  });

  it('accepts as many periods as one query allows', async () => {
    const unknown = Array.from({ length: 238 }, () => randomUUID());

    expect(await summary([january.id, ...unknown, february.id])).toEqual(
      expectedSummary()
    );
  });

  it('adds up the dates of a month, whatever their period', async () => {
    const january1 = await calendar(`${year}-01`);

    expect(january1).toEqual({
      month: `${year}-01`,
      days: [
        { date: dates.monday, count: 1, amountCents: 10040 },
        { date: dates.tuesday, count: 1, amountCents: 6000000 },
        { date: dates.nextMonday, count: 1, amountCents: 10049 },
      ],
      notices: {
        transfers: { count: 1, amountCents: 2000000 },
        excluded: { count: 0, amountCents: 0 },
        otherMonthPeriod: { count: 0, amountCents: 0 },
      },
    });
    expect(await calendar(`${year}-03`)).toEqual({
      month: `${year}-03`,
      days: [{ date: dates.march, count: 1, amountCents: 3000000 }],
      notices: {
        transfers: { count: 0, amountCents: 0 },
        excluded: { count: 0, amountCents: 0 },
        otherMonthPeriod: { count: 1, amountCents: 3000000 },
      },
    });
  });

  it.each(['2000-01', '9998-12'])(
    'answers for %s, a limit of the calendar',
    async (month) => {
      expect(await calendar(month)).toEqual({
        month,
        days: [],
        notices: {
          transfers: { count: 0, amountCents: 0 },
          excluded: { count: 0, amountCents: 0 },
          otherMonthPeriod: { count: 0, amountCents: 0 },
        },
      });
    }
  );

  const item = (
    id: string,
    date: string,
    period: PeriodRef,
    description: string,
    amountCents: number
  ): ExpenseItem => ({
    id,
    date,
    periodName: period.name,
    categoryName,
    description,
    amountCents,
  });

  const totals = (count: number, amountCents: number): CategoryTotal[] => [
    { categoryId, categoryName, count, amountCents },
  ];

  it('lists a weekday with the figures of the summary', async () => {
    const detail = await items(
      `scope=weekday&periodIds=${january.id},${february.id}&weekday=1&measure=total`
    );

    expect(detail).toEqual({
      count: 2,
      amountCents: 20089,
      categories: totals(2, 20089),
      items: [
        item(ids.rent, dates.nextMonday, january, 'Arriendo', 10049),
        item(ids.market, dates.monday, january, 'Mercado', 10040),
      ],
      nextOffset: null,
    });
  });

  it('lists a date without its transfer, and an empty one', async () => {
    expect(await items(`scope=date&date=${dates.tuesday}`)).toEqual({
      count: 1,
      amountCents: 6000000,
      categories: totals(1, 6000000),
      items: [item(ids.dinner, dates.tuesday, january, 'Cena', 6000000)],
      nextOffset: null,
    });
    expect(await items(`scope=date&date=${plusDays(dates.monday, 3)}`)).toEqual(
      { count: 0, amountCents: 0, categories: [], items: [], nextOffset: null }
    );
  });

  it('averages only the dates of the period months up to the day', async () => {
    const average = (weekday: number, asOf: string) =>
      items(
        `scope=weekday&periodIds=${january.id},${february.id}` +
          `&weekday=${weekday}&measure=average&asOf=${asOf}`
      );
    const nothing = {
      count: 0,
      amountCents: 0,
      categories: [],
      items: [],
      nextOffset: null,
    };

    expect(await average(1, dates.monday)).toEqual({
      count: 1,
      amountCents: 10040,
      categories: totals(1, 10040),
      items: [item(ids.market, dates.monday, january, 'Mercado', 10040)],
      nextOffset: null,
    });
    expect(await average(5, `${year}-12-31`)).toEqual({
      count: 1,
      amountCents: 5000000,
      categories: totals(1, 5000000),
      items: [item(ids.lunch, dates.friday, february, 'Almuerzo', 5000000)],
      nextOffset: null,
    });
    // Dated in March, a month without a chosen period.
    expect(await average(6, `${year}-12-31`)).toEqual(nothing);
    expect(await average(5, plusDays(dates.friday, -1))).toEqual(nothing);
  });

  it('leaves the excluded categories out of every figure', async () => {
    const chosen = `periodIds=${january.id},${february.id}`;
    const excluded = `excludedCategoryIds=${categoryId}`;
    const none = { count: 0, amountCents: 0 };

    const filtered = await expectOk(
      await summaryRoute(
        request('GET', `${BASE}/summary?${chosen}&${excluded}`)
      ),
      'summary'
    );
    // Every expense of the run shares the category, transfers apart.
    expect(filtered.notices.transfers).toEqual({
      count: 1,
      amountCents: 2000000,
    });
    expect(filtered.weekdays.map((day: any) => day.total.amountCents)).toEqual([
      0, 0, 0, 0, 0, 0, 0,
    ]);
    expect(filtered.notices.excluded.count).toBeGreaterThan(0);

    const month = await expectOk(
      await calendarRoute(
        request('GET', `${BASE}/calendar?month=${year}-01&${excluded}`)
      ),
      'calendar'
    );
    expect(month.days).toEqual([]);
    expect(month.notices.otherMonthPeriod).toEqual(none);

    expect(
      await items(`scope=weekday&${chosen}&weekday=1&measure=total&${excluded}`)
    ).toEqual({ ...none, categories: [], items: [], nextOffset: null });
  });

  it('pages 250 expenses without repeating or missing any', async () => {
    const june = await createPeriod('junio', 5, year);
    const category = await createCategory('paginas');
    const monday = firstMonday(`${year}-06`);
    const created: ExpenseItem[] = [];
    for (let i = 0; i < 250; i++) {
      // Repeated amounts and dates, so that the order needs the id.
      const date = plusDays(monday, 7 * (i % 3));
      const amount = 1000 + (i % 40);
      const description = `Gasto ${i}`;
      const id = await createExpense({
        periodId: june.id,
        categoryId: category.id,
        date,
        amount,
        description,
      });
      created.push({
        id,
        date,
        periodName: june.name,
        categoryName: category.name,
        description,
        amountCents: amount * 100,
      });
    }
    const ordered = [...created].sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        b.amountCents - a.amountCents ||
        (a.id < b.id ? -1 : 1)
    );
    const amountCents = created.reduce((sum, e) => sum + e.amountCents, 0);
    const page = (offset: number) =>
      items(
        `scope=weekday&periodIds=${june.id}&weekday=1&measure=total&offset=${offset}`
      );
    const expected = (offset: number, nextOffset: number | null) => ({
      count: 250,
      amountCents,
      categories: [
        {
          categoryId: category.id,
          categoryName: category.name,
          count: 250,
          amountCents,
        },
      ],
      items: ordered.slice(offset, offset + 100),
      nextOffset,
    });

    expect(await page(0)).toEqual(expected(0, 100));
    expect(await page(100)).toEqual(expected(100, 200));
    expect(await page(200)).toEqual(expected(200, null));
    expect(await page(300)).toEqual(expected(300, null));
    // The summary breaks a tie in amount by id alone, whatever the date.
    const [top] = [...created].sort(
      (a, b) => b.amountCents - a.amountCents || (a.id < b.id ? -1 : 1)
    );
    expect((await summary([june.id])).weekdays[0].total).toEqual({
      count: 250,
      amountCents,
      hasNegative: false,
      largest: {
        id: top.id,
        date: top.date,
        description: top.description,
        categoryName: category.name,
        amountCents: top.amountCents,
      },
    });
  });
});
