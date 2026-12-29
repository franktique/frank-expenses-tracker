import { randomInt, randomUUID } from 'crypto';
import { NextRequest } from 'next/server';
import { sql } from '@/lib/db';
import { POST as createCategoryRoute } from '@/app/api/categories/route';
import { DELETE as deleteCategoryRoute } from '@/app/api/categories/[id]/route';
import { POST as createExpenseRoute } from '@/app/api/expenses/route';
import { DELETE as deleteExpenseRoute } from '@/app/api/expenses/[id]/route';
import { POST as createPeriodRoute } from '@/app/api/periods/route';
import { DELETE as deletePeriodRoute } from '@/app/api/periods/[id]/route';
import type { PeriodRef } from '@/types/weekday-expenses';

/**
 * Test data is created only through the route handlers. Every period and
 * category is named `int-<runId>-…`. SQL here is read-only.
 */
export const runId = randomUUID().slice(0, 8);
export const prefix = `int-${runId}`;

const created = {
  expenses: [] as string[],
  periods: [] as string[],
  categories: [] as string[],
};

export const request = (method: string, path: string, body?: unknown) =>
  new NextRequest(`http://test/api${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const idContext = (id: string) => ({ params: Promise.resolve({ id }) });

export async function expectOk(response: Response, what: string) {
  const payload = await response.json();
  if (response.status >= 400) {
    throw new Error(
      `${what} failed with status ${response.status}: ${JSON.stringify(payload)}`
    );
  }
  return payload;
}

/** Assertion-only SQL read. Never use it to prepare data. */
export async function readRows<T = Record<string, unknown>>(
  query: ReturnType<typeof sql>
): Promise<T[]> {
  return (await query) as unknown as T[];
}

/**
 * A year without periods or expenses, so that reads by date only see the data
 * of this run.
 */
export async function unusedYear(): Promise<number> {
  for (let attempt = 0; attempt < 20; attempt++) {
    const year = randomInt(2100, 2900);
    const [{ used }] = await readRows<{ used: boolean }>(sql`
      SELECT EXISTS (SELECT 1 FROM periods WHERE year = ${year})
        OR EXISTS (
          SELECT 1 FROM expenses
          WHERE date >= make_date(${year}, 1, 1)
            AND date < make_date(${year + 1}, 1, 1)
        ) AS used
    `);
    if (!used) return year;
  }
  throw new Error('No unused year found');
}

/** `month` goes from 0 to 11. */
export async function createPeriod(
  name: string,
  month: number,
  year: number
): Promise<PeriodRef> {
  const period = await expectOk(
    await createPeriodRoute(
      request('POST', '/periods', { name: `${prefix}-${name}`, month, year })
    ),
    'create period'
  );
  created.periods.push(period.id);
  return { id: period.id, name: period.name, month, year };
}

export async function createCategory(
  name: string
): Promise<{ id: string; name: string }> {
  const category = await expectOk(
    await createCategoryRoute(
      request('POST', '/categories', { name: `${prefix}-${name}` })
    ),
    'create category'
  );
  created.categories.push(category.id);
  return { id: category.id, name: category.name };
}

export async function createExpense(expense: {
  periodId: string;
  categoryId: string;
  date: string;
  amount: number;
  description?: string;
  pending?: boolean;
  isVerified?: boolean;
  destinationFundId?: string;
}): Promise<string> {
  const row = await expectOk(
    await createExpenseRoute(
      request('POST', '/expenses', {
        period_id: expense.periodId,
        category_id: expense.categoryId,
        date: expense.date,
        amount: expense.amount,
        description: expense.description ?? 'Gasto de prueba',
        payment_method: 'debit',
        pending: expense.pending,
        is_verified: expense.isVerified,
        destination_fund_id: expense.destinationFundId,
      })
    ),
    'create expense'
  );
  created.expenses.push(row.id);
  return row.id;
}

/** Removes through the routes everything these helpers created. */
export async function cleanUp(): Promise<void> {
  for (const id of created.expenses.splice(0)) {
    await expectOk(
      await deleteExpenseRoute(
        request('DELETE', `/expenses/${id}`),
        idContext(id)
      ),
      'delete expense'
    );
  }
  for (const id of created.periods.splice(0)) {
    await expectOk(
      await deletePeriodRoute(request('DELETE', `/periods/${id}`), {
        params: { id },
      }),
      'delete period'
    );
  }
  for (const id of created.categories.splice(0)) {
    await expectOk(
      await deleteCategoryRoute(
        request('DELETE', `/categories/${id}`),
        idContext(id)
      ),
      'delete category'
    );
  }
}
