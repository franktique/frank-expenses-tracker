import { randomUUID } from 'crypto';
import { NextRequest } from 'next/server';
import { sql } from '@/lib/db';
import { saveStatement } from '@/lib/card-statements/server';
import { POST as createCardRoute } from '@/app/api/credit-cards/route';
import { DELETE as deleteCardRoute } from '@/app/api/credit-cards/[id]/route';
import { POST as createExpenseRoute } from '@/app/api/expenses/route';
import { DELETE as deleteExpenseRoute } from '@/app/api/expenses/[id]/route';
import { POST as createCategoryRoute } from '@/app/api/categories/route';
import { DELETE as deleteCategoryRoute } from '@/app/api/categories/[id]/route';
import { POST as createPeriodRoute } from '@/app/api/periods/route';
import { DELETE as deletePeriodRoute } from '@/app/api/periods/[id]/route';
import { DELETE as deleteStatementRoute } from '@/app/api/card-statements/[id]/route';
import type { ParsedStatement } from '@/types/card-statements';

/**
 * Test data is created only through the route handlers (and the statement
 * save function the upload route calls; the upload route itself needs a PDF).
 * Every row is named `int-<runId>-…`. SQL here is read-only.
 */
export const runId = randomUUID().slice(0, 8);
export const prefix = `int-${runId}`;

const BASE = 'http://test/api';

const request = (method: string, path: string, body?: unknown) =>
  new NextRequest(`${BASE}${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const idContext = (id: string) => ({ params: Promise.resolve({ id }) });

async function expectOk(response: Response, what: string) {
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

export async function createCard(
  name: string,
  overrides: Record<string, unknown> = {}
): Promise<{ id: string; bank_name: string; last_four_digits: string }> {
  const lastFour = String(Math.floor(1000 + Math.random() * 9000));
  const payload = await expectOk(
    await createCardRoute(
      request('POST', '/credit-cards', {
        bank_name: `${prefix}-${name}`,
        franchise: 'visa',
        last_four_digits: lastFour,
        ...overrides,
      })
    ),
    'create card'
  );
  return payload.credit_card;
}

export async function createPeriod(
  name: string,
  month: number,
  year: number
): Promise<{ id: string; month: number; year: number }> {
  return expectOk(
    await createPeriodRoute(
      request('POST', '/periods', { name: `${prefix}-${name}`, month, year })
    ),
    'create period'
  );
}

export async function createCategory(
  name: string
): Promise<{ id: string; name: string }> {
  const payload = await expectOk(
    await createCategoryRoute(
      request('POST', '/categories', { name: `${prefix}-${name}` })
    ),
    'create category'
  );
  return payload.category ?? payload;
}

export interface ExpenseInput {
  categoryId: string;
  periodId: string;
  date: string;
  amount: number;
  description: string;
  paymentMethod?: 'cash' | 'credit' | 'debit';
  creditCardId?: string | null;
}

export async function createExpense(
  input: ExpenseInput
): Promise<{ id: string }> {
  return expectOk(
    await createExpenseRoute(
      request('POST', '/expenses', {
        category_id: input.categoryId,
        period_id: input.periodId,
        date: input.date,
        amount: input.amount,
        description: `${prefix}-${input.description}`,
        payment_method: input.paymentMethod ?? 'credit',
        credit_card_id: input.creditCardId ?? null,
      })
    ),
    'create expense'
  );
}

export async function createStatement(
  parsed: ParsedStatement
): Promise<{ id: string; replaced: boolean; month: number; year: number }> {
  return saveStatement(parsed);
}

async function deleteByIds(
  rows: { id: string }[],
  remove: (req: NextRequest, ctx: any) => Promise<Response>,
  path: string,
  plainParams = false
) {
  for (const { id } of rows) {
    await remove(
      request('DELETE', `${path}/${id}`),
      plainParams ? { params: { id } } : idContext(id)
    );
  }
}

async function cleanup(runPrefix: string) {
  const like = `${runPrefix}-%`;
  const expenses = await readRows<{ id: string }>(
    sql`SELECT id FROM expenses WHERE description LIKE ${like}`
  );
  const cards = await readRows<{ id: string }>(
    sql`SELECT id FROM credit_cards WHERE bank_name LIKE ${like}`
  );
  const statements = cards.length
    ? await readRows<{ id: string }>(
        sql`SELECT id FROM card_statements
            WHERE credit_card_id = ANY(${cards.map((c) => c.id)}::uuid[])`
      )
    : [];
  const categories = await readRows<{ id: string }>(
    sql`SELECT id FROM categories WHERE name LIKE ${like}`
  );
  const periods = await readRows<{ id: string }>(
    sql`SELECT id FROM periods WHERE name LIKE ${like}`
  );

  await deleteByIds(expenses, deleteExpenseRoute, '/expenses');
  await deleteByIds(statements, deleteStatementRoute, '/card-statements');
  await deleteByIds(cards, deleteCardRoute, '/credit-cards');
  await deleteByIds(categories, deleteCategoryRoute, '/categories');
  await deleteByIds(periods, deletePeriodRoute, '/periods', true);
}

/** Removes the rows this run created. */
export const cleanupRun = () => cleanup(prefix);

/**
 * Removes everything left by crashed runs. A run is stale when its cards are
 * older than one hour (categories and periods have no timestamp, so the card
 * ages the whole run); the age limit spares any concurrent run.
 */
export async function cleanupStale() {
  const stale = await readRows<{ bank_name: string }>(
    sql`SELECT bank_name FROM credit_cards
        WHERE bank_name LIKE 'int-%'
          AND created_at < NOW() - INTERVAL '1 hour'`
  );
  const runIds = new Set(
    stale.map((row) => /^int-([^-]+)-/.exec(row.bank_name)?.[1]).filter(Boolean)
  );
  for (const id of runIds) await cleanup(`int-${id}`);
}
