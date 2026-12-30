/**
 * @jest-environment node
 */
import {
  fetchCalendarGroups,
  fetchItemsPage,
  fetchSelectedPeriods,
  fetchSummaryGroups,
} from '../queries';
import { sql } from '@/lib/db';

jest.mock('@/lib/db', () => ({ sql: jest.fn() }));

const mockSql = sql as unknown as jest.Mock;

const ids = [
  '11111111-1111-4111-8111-111111111111',
  '22222222-2222-4222-8222-222222222222',
];

/** Text and parameters of the only statement sent. */
function sent() {
  expect(mockSql).toHaveBeenCalledTimes(1);
  const [strings, ...values] = mockSql.mock.calls[0];
  return {
    text: (strings as string[]).join('?').replace(/\s+/g, ' ').trim(),
    values,
  };
}

const COUNTED = '(e.pending IS NULL OR e.pending = false)';
const excluded = ['33333333-3333-4333-8333-333333333333'];
const IS_EXCLUDED = '(e.category_id = ANY(?::uuid[]))';
const WRITES = /\b(INSERT|UPDATE|DELETE|ALTER|CREATE|DROP|TRUNCATE)\b/i;

beforeEach(() => {
  mockSql.mockReset();
});

describe('fetchSelectedPeriods', () => {
  it('reads the periods among the ids', async () => {
    const row = { id: ids[0], name: 'Agosto 2026', month: 7, year: 2026 };
    mockSql.mockResolvedValueOnce([row]);

    expect(await fetchSelectedPeriods(ids)).toEqual([row]);
    const { text, values } = sent();
    expect(text).toBe(
      'SELECT id, name, month, year FROM periods WHERE id = ANY(?::uuid[])'
    );
    expect(values).toEqual([ids]);
  });
});

describe('fetchSummaryGroups', () => {
  const largest = {
    id: 'e1',
    date: '2026-08-31',
    description: 'Mercado',
    categoryName: 'Hogar',
    amountCents: '8000000',
  };

  it('groups by period, date and transfer and converts the cents', async () => {
    mockSql.mockResolvedValueOnce([
      {
        period_id: ids[0],
        date: '2026-08-31',
        is_transfer: false,
        is_excluded: true,
        count: 2,
        amount_cents: '12050000',
        has_negative: true,
        largest,
      },
    ]);

    expect(await fetchSummaryGroups(ids, excluded)).toEqual([
      {
        periodId: ids[0],
        date: '2026-08-31',
        isTransfer: false,
        isExcluded: true,
        count: 2,
        amountCents: 12050000,
        hasNegative: true,
        largest: { ...largest, amountCents: 8000000 },
      },
    ]);
    const { text, values } = sent();
    expect(values).toEqual([excluded, ids]);
    expect(text).toContain(`${IS_EXCLUDED} AS is_excluded`);
    expect(text).toContain(COUNTED);
    expect(text).toContain('e.period_id = ANY(?::uuid[])');
    expect(text).toContain("to_char(e.date, 'YYYY-MM-DD')");
    expect(text).toContain('(SUM(e.amount) * 100)::bigint::text');
    expect(text).toContain('ORDER BY e.amount DESC, e.id ASC');
    expect(text).toContain(
      'GROUP BY e.period_id, e.date, (e.destination_fund_id IS NOT NULL), is_excluded'
    );
    expect(text).not.toContain('is_verified');
    expect(text).not.toMatch(WRITES);
  });

  it('fails when an amount is not an exact number of cents', async () => {
    mockSql.mockResolvedValueOnce([
      { amount_cents: '9007199254740993', count: 1, largest },
    ]);

    await expect(fetchSummaryGroups(ids, [])).rejects.toThrow(
      new RangeError('Amount in cents is not a safe integer')
    );
  });
});

describe('fetchCalendarGroups', () => {
  it('reads a half-open month whatever the period', async () => {
    mockSql.mockResolvedValueOnce([
      {
        date: '2026-12-31',
        is_transfer: true,
        is_excluded: false,
        period_month: 0,
        period_year: 2027,
        count: 1,
        amount_cents: '500',
      },
    ]);

    expect(await fetchCalendarGroups('2026-12', excluded)).toEqual([
      {
        date: '2026-12-31',
        isTransfer: true,
        isExcluded: false,
        periodMonth: { month: 0, year: 2027 },
        count: 1,
        amountCents: 500,
      },
    ]);
    const { text, values } = sent();
    expect(values).toEqual([excluded, '2026-12-01', '2027-01-01']);
    expect(text).toContain(`${IS_EXCLUDED} AS is_excluded`);
    expect(text).toContain(COUNTED);
    expect(text).toContain('e.date >= ?::date AND e.date < ?::date');
    expect(text).not.toContain('period_id = ANY');
    expect(text).not.toMatch(WRITES);
  });
});

describe('fetchItemsPage', () => {
  const row = (id: string | null) => ({
    total_count: 101,
    total_cents: '999',
    categories: [
      {
        categoryId: '66666666-6666-4666-8666-666666666666',
        categoryName: 'Hogar',
        count: 101,
        amountCents: '999',
      },
    ],
    id,
    date: '2026-08-31',
    period_name: 'Septiembre 2026',
    category_name: 'Hogar',
    description: 'Mercado',
    amount_cents: '800',
  });

  it('takes count, sum and page from one filtered set', async () => {
    mockSql.mockResolvedValueOnce([row('e1')]);

    expect(
      await fetchItemsPage({
        periodIds: ids,
        weekday: 5,
        date: null,
        asOf: '2026-12-28',
        offset: 100,
        excludedCategoryIds: excluded,
      })
    ).toEqual({
      count: 101,
      amountCents: 999,
      categories: [
        {
          categoryId: '66666666-6666-4666-8666-666666666666',
          categoryName: 'Hogar',
          count: 101,
          amountCents: 999,
        },
      ],
      items: [
        {
          id: 'e1',
          date: '2026-08-31',
          periodName: 'Septiembre 2026',
          categoryName: 'Hogar',
          description: 'Mercado',
          amountCents: 800,
        },
      ],
    });
    const { text, values } = sent();
    expect(values).toEqual([
      excluded,
      ids,
      ids,
      5,
      5,
      null,
      null,
      '2026-12-28',
      '2026-12-28',
      ids,
      100,
      100,
    ]);
    expect(text).toContain(COUNTED);
    expect(text).toContain('e.destination_fund_id IS NULL');
    expect(text).toContain('e.category_id <> ALL(?::uuid[])');
    expect(text).toContain(
      '(?::uuid[] IS NULL OR e.period_id = ANY(?::uuid[]))'
    );
    expect(text).toContain(
      '(?::int IS NULL OR EXTRACT(ISODOW FROM e.date) = ?::int)'
    );
    expect(text).toContain('(?::date IS NULL OR e.date = ?::date)');
    expect(text).toContain('?::date IS NULL OR (e.date <= ?::date');
    expect(text).toContain('make_date(m.year, m.month + 1, 1)');
    expect(text).toContain(
      'ORDER BY date DESC, amount DESC, id ASC LIMIT ? OFFSET ?'
    );
    expect(text).toContain('GROUP BY m.category_id, c.name');
    expect(text).toMatch(
      /ORDER BY page\.date DESC, page\.amount DESC, page\.id ASC$/
    );
    expect(text.match(/FROM expenses/g)).toEqual(['FROM expenses']);
    expect(text).not.toMatch(WRITES);
  });

  it('keeps count and sum when the page is empty', async () => {
    mockSql.mockResolvedValueOnce([row(null)]);

    expect(
      await fetchItemsPage({
        periodIds: null,
        weekday: null,
        date: '2026-08-31',
        asOf: null,
        offset: 200,
        excludedCategoryIds: [],
      })
    ).toEqual({
      count: 101,
      amountCents: 999,
      categories: [
        {
          categoryId: '66666666-6666-4666-8666-666666666666',
          categoryName: 'Hogar',
          count: 101,
          amountCents: 999,
        },
      ],
      items: [],
    });
    expect(sent().values).toEqual([
      [],
      null,
      null,
      null,
      null,
      '2026-08-31',
      '2026-08-31',
      null,
      null,
      null,
      100,
      200,
    ]);
  });
});
