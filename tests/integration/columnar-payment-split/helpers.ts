import { randomUUID } from 'crypto';
import { NextRequest } from 'next/server';
import { sql } from '@/lib/db';
import { POST as createPlanRoute } from '@/app/api/columnar-plans/route';
import {
  DELETE as deletePlanRoute,
  GET as getPlanRoute,
} from '@/app/api/columnar-plans/[id]/route';
import { PUT as putCellsRoute } from '@/app/api/columnar-plans/[id]/cells/route';
import { POST as addRowRoute } from '@/app/api/columnar-plans/[id]/rows/route';
import { POST as createCategoryRoute } from '@/app/api/categories/route';
import { DELETE as deleteCategoryRoute } from '@/app/api/categories/[id]/route';
import type {
  ColumnarPlanDetail,
  ColumnarRow,
  PaymentType,
} from '@/types/columnar-plan';

/**
 * Test data is created only through the route handlers. Every plan and
 * category is named `int-<runId>-…`. SQL here is read-only.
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

export interface TestPlan {
  id: string;
  startMonthKey: number;
  incomeRowId: string;
  savingRowId: string;
}

export async function createPlan(
  name: string,
  startMonthKey = 2030 * 12,
  monthCount: 12 | 24 | 36 = 12
): Promise<TestPlan> {
  const created = await expectOk(
    await createPlanRoute(
      request('POST', '/columnar-plans', {
        name: `${prefix}-${name}`,
        startMonthKey,
        monthCount,
      })
    ),
    'create plan'
  );
  const detail = await getPlan(created.plan.id);
  const income = detail.rows.find((r) => r.section === 'income');
  const saving = detail.rows.find((r) => r.section === 'saving');
  if (!income || !saving) throw new Error('New plan has no default rows');
  return {
    id: created.plan.id,
    startMonthKey,
    incomeRowId: income.id,
    savingRowId: saving.id,
  };
}

export async function getPlan(planId: string): Promise<ColumnarPlanDetail> {
  return expectOk(
    await getPlanRoute(request('GET', `/columnar-plans/${planId}`), {
      ...idContext(planId),
    }),
    'get plan'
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

export async function addExpenseRow(
  planId: string,
  categoryId: string
): Promise<ColumnarRow> {
  const detail = await getPlan(planId);
  const payload = await expectOk(
    await addRowRoute(
      request('POST', `/columnar-plans/${planId}/rows`, {
        baseRevision: detail.plan.revision,
        section: 'expense',
        categoryId,
      }),
      idContext(planId)
    ),
    'add expense row'
  );
  return payload.row;
}

export interface CellInput {
  rowId: string;
  monthKey: number;
  paymentType: PaymentType;
  amount: string;
}

export interface PutCellsResult {
  revision: number;
  conflict: boolean;
  applied: number;
  skipped: number;
}

export type CreateRowInput =
  | { id: string; section: 'income' | 'saving'; name: string }
  | { id: string; section: 'expense'; categoryId: string };

/**
 * Sends one `PUT …/cells` with the plan's current revision. `createRows`
 * creates new rows in the same request, as a preload does.
 */
export async function putCells(
  planId: string,
  changes: CellInput[],
  createRows?: CreateRowInput[]
): Promise<PutCellsResult> {
  const detail = await getPlan(planId);
  return expectOk(
    await putCellsRoute(
      request('PUT', `/columnar-plans/${planId}/cells`, {
        baseRevision: detail.plan.revision,
        changes,
        ...(createRows ? { createRows } : {}),
      }),
      idContext(planId)
    ),
    'put cells'
  );
}

/** Cells of a plan as the plan detail endpoint returns them, ordered. */
export async function getCells(planId: string) {
  const detail = await getPlan(planId);
  return [...detail.cells].sort(
    (a, b) =>
      a.rowId.localeCompare(b.rowId) ||
      a.monthKey - b.monthKey ||
      a.paymentType.localeCompare(b.paymentType)
  );
}

async function cleanup(runPrefix: string) {
  const like = `${runPrefix}-%`;
  const plans = await readRows<{ id: string }>(
    sql`SELECT id FROM columnar_plans WHERE name LIKE ${like}`
  );
  const categories = await readRows<{ id: string }>(
    sql`SELECT id FROM categories WHERE name LIKE ${like}`
  );
  for (const { id } of plans) {
    await deletePlanRoute(request('DELETE', `/columnar-plans/${id}`), {
      ...idContext(id),
    });
  }
  for (const { id } of categories) {
    await deleteCategoryRoute(request('DELETE', `/categories/${id}`), {
      ...idContext(id),
    });
  }
}

/** Removes the plans and categories this run created. */
export const cleanupRun = () => cleanup(prefix);

/**
 * Removes everything left by crashed runs: plans named `int-…` untouched for
 * more than one hour (the age limit spares any concurrent run), and the
 * categories of the same run ids.
 */
export async function cleanupStale() {
  const stale = await readRows<{ name: string }>(
    sql`SELECT name FROM columnar_plans
        WHERE name LIKE 'int-%'
          AND updated_at < NOW() - INTERVAL '1 hour'`
  );
  const runIds = new Set(
    stale.map((row) => /^int-([^-]+)-/.exec(row.name)?.[1]).filter(Boolean)
  );
  for (const id of runIds) await cleanup(`int-${id}`);
}
