import { sql } from '@/lib/db';
import { addMonths } from '@/lib/weekday-expenses/dates';
import type {
  CategoryTotal,
  CountedAmount,
  ExpenseItem,
  LargestExpense,
  PeriodRef,
} from '@/types/weekday-expenses';
import { parseCents } from './cents';
import { PAGE_SIZE, type ItemsQuery } from './params';

/** Expenses of one period on one date, transfers apart. */
export interface SummaryGroup extends CountedAmount {
  periodId: string;
  date: string;
  isTransfer: boolean;
  isExcluded: boolean;
  hasNegative: boolean;
  largest: LargestExpense;
}

/** Expenses of one date that share the month of their period. */
export interface CalendarGroup extends CountedAmount {
  date: string;
  isTransfer: boolean;
  isExcluded: boolean;
  periodMonth: Pick<PeriodRef, 'month' | 'year'>;
}

export type ItemsPage = CountedAmount & {
  categories: CategoryTotal[];
  items: ExpenseItem[];
};

// An expense is counted when it is confirmed; with a destination fund it is a
// transfer between funds instead of spending.

export async function fetchSelectedPeriods(
  periodIds: string[]
): Promise<PeriodRef[]> {
  return await sql`
    SELECT id, name, month, year
    FROM periods
    WHERE id = ANY(${periodIds}::uuid[])
  `;
}

export async function fetchSummaryGroups(
  periodIds: string[],
  excludedCategoryIds: string[]
): Promise<SummaryGroup[]> {
  const rows = await sql`
    SELECT
      e.period_id,
      to_char(e.date, 'YYYY-MM-DD') AS date,
      (e.destination_fund_id IS NOT NULL) AS is_transfer,
      (e.category_id = ANY(${excludedCategoryIds}::uuid[])) AS is_excluded,
      COUNT(*)::int AS count,
      (SUM(e.amount) * 100)::bigint::text AS amount_cents,
      BOOL_OR(e.amount < 0) AS has_negative,
      (ARRAY_AGG(
        json_build_object(
          'id', e.id,
          'date', to_char(e.date, 'YYYY-MM-DD'),
          'description', e.description,
          'categoryName', c.name,
          'amountCents', (e.amount * 100)::bigint::text
        )
        ORDER BY e.amount DESC, e.id ASC
      ))[1] AS largest
    FROM expenses e
    JOIN categories c ON c.id = e.category_id
    WHERE (e.pending IS NULL OR e.pending = false)
      AND e.period_id = ANY(${periodIds}::uuid[])
    GROUP BY e.period_id, e.date, (e.destination_fund_id IS NOT NULL),
      is_excluded
  `;

  return rows.map((row: any) => ({
    periodId: row.period_id,
    date: row.date,
    isTransfer: row.is_transfer,
    isExcluded: row.is_excluded,
    count: row.count,
    amountCents: parseCents(row.amount_cents),
    hasNegative: row.has_negative,
    largest: {
      ...row.largest,
      amountCents: parseCents(row.largest.amountCents),
    },
  }));
}

export async function fetchCalendarGroups(
  month: string,
  excludedCategoryIds: string[]
): Promise<CalendarGroup[]> {
  const from = `${month}-01`;
  const before = `${addMonths(month, 1)}-01`;
  const rows = await sql`
    SELECT
      to_char(e.date, 'YYYY-MM-DD') AS date,
      (e.destination_fund_id IS NOT NULL) AS is_transfer,
      (e.category_id = ANY(${excludedCategoryIds}::uuid[])) AS is_excluded,
      p.month AS period_month,
      p.year AS period_year,
      COUNT(*)::int AS count,
      (SUM(e.amount) * 100)::bigint::text AS amount_cents
    FROM expenses e
    JOIN periods p ON p.id = e.period_id
    WHERE (e.pending IS NULL OR e.pending = false)
      AND e.date >= ${from}::date AND e.date < ${before}::date
    GROUP BY e.date, (e.destination_fund_id IS NOT NULL), p.month, p.year,
      is_excluded
  `;

  return rows.map((row: any) => ({
    date: row.date,
    isTransfer: row.is_transfer,
    isExcluded: row.is_excluded,
    periodMonth: { month: row.period_month, year: row.period_year },
    count: row.count,
    amountCents: parseCents(row.amount_cents),
  }));
}

export async function fetchItemsPage({
  periodIds,
  weekday,
  date,
  asOf,
  offset,
  excludedCategoryIds,
}: ItemsQuery): Promise<ItemsPage> {
  // The totals are joined to the page so that they survive an empty one.
  // With asOf, only dates of the months of the periods, up to that day.
  // The categories go in the first row only, not repeated in the whole page.
  const rows = await sql`
    WITH matching AS (
      SELECT e.id, e.date, e.amount, e.description, e.period_id, e.category_id
      FROM expenses e
      WHERE (e.pending IS NULL OR e.pending = false)
        AND e.destination_fund_id IS NULL
        AND e.category_id <> ALL(${excludedCategoryIds}::uuid[])
        AND (${periodIds}::uuid[] IS NULL OR e.period_id = ANY(${periodIds}::uuid[]))
        AND (${weekday}::int IS NULL OR EXTRACT(ISODOW FROM e.date) = ${weekday}::int)
        AND (${date}::date IS NULL OR e.date = ${date}::date)
        AND (${asOf}::date IS NULL OR (e.date <= ${asOf}::date AND EXISTS (
          SELECT 1
          FROM periods m
          WHERE m.id = ANY(${periodIds}::uuid[])
            AND e.date >= make_date(m.year, m.month + 1, 1)
            AND e.date < make_date(m.year, m.month + 1, 1) + INTERVAL '1 month'
        )))
    ),
    totals AS (
      SELECT
        COUNT(*)::int AS total_count,
        COALESCE((SUM(amount) * 100)::bigint, 0)::text AS total_cents
      FROM matching
    ),
    by_category AS (
      SELECT
        m.category_id,
        c.name,
        COUNT(*)::int AS count,
        SUM(m.amount) AS amount
      FROM matching m
      JOIN categories c ON c.id = m.category_id
      GROUP BY m.category_id, c.name
    ),
    page AS (
      SELECT * FROM matching
      ORDER BY date DESC, amount DESC, id ASC
      LIMIT ${PAGE_SIZE} OFFSET ${offset}
    )
    SELECT
      t.total_count,
      t.total_cents,
      CASE WHEN ROW_NUMBER() OVER (
        ORDER BY page.date DESC, page.amount DESC, page.id ASC
      ) = 1 THEN (
        SELECT COALESCE(json_agg(
          json_build_object(
            'categoryId', b.category_id,
            'categoryName', b.name,
            'count', b.count,
            'amountCents', (b.amount * 100)::bigint::text
          )
          ORDER BY b.amount DESC, b.name ASC, b.category_id ASC
        ), '[]'::json)
        FROM by_category b
      ) END AS categories,
      page.id,
      to_char(page.date, 'YYYY-MM-DD') AS date,
      p.name AS period_name,
      c.name AS category_name,
      page.description,
      (page.amount * 100)::bigint::text AS amount_cents
    FROM totals t
    LEFT JOIN page ON true
    LEFT JOIN periods p ON p.id = page.period_id
    LEFT JOIN categories c ON c.id = page.category_id
    ORDER BY page.date DESC, page.amount DESC, page.id ASC
  `;

  return {
    count: rows[0].total_count,
    amountCents: parseCents(rows[0].total_cents),
    categories: rows[0].categories.map((category: any) => ({
      ...category,
      amountCents: parseCents(category.amountCents),
    })),
    items: rows
      .filter((row: any) => row.id !== null)
      .map((row: any) => ({
        id: row.id,
        date: row.date,
        periodName: row.period_name,
        categoryName: row.category_name,
        description: row.description,
        amountCents: parseCents(row.amount_cents),
      })),
  };
}
