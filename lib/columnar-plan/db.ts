import { sql } from '@/lib/db';
import type {
  ColumnarCell,
  ColumnarPlan,
  ColumnarPlanDetail,
  ColumnarRow,
  ColumnarSubgroup,
  ColumnarViewState,
  PlanSection,
} from '@/types/columnar-plan';

type DbRow = Record<string, any>;

const toIso = (value: unknown): string =>
  value instanceof Date ? value.toISOString() : String(value);

/** Fila de `columnar_plans` → `ColumnarPlan`. */
export function mapPlanRow(p: DbRow): ColumnarPlan {
  return {
    id: p.id,
    name: p.name,
    startMonthKey: Number(p.start_month_key),
    monthCount: Number(p.month_count),
    initialBalance: String(p.initial_balance),
    viewState: (p.view_state ?? {}) as ColumnarViewState,
    revision: Number(p.revision),
    updatedAt: toIso(p.updated_at),
  };
}

/** Fila de `columnar_plan_rows` → `ColumnarRow`. */
export function mapRowRecord(r: DbRow): ColumnarRow {
  return {
    id: r.id,
    section: r.section as PlanSection,
    name: r.name,
    categoryId: r.category_id ?? null,
    categoryDeleted: r.section === 'expense' && r.category_id == null,
    subgroupId: r.subgroup_id ?? null,
    displayOrder: Number(r.display_order),
    isHidden: Boolean(r.is_hidden),
    ...(r.section === 'saving' && {
      initialBalance: String(r.initial_balance),
    }),
  };
}

/** Fila de `columnar_plan_subgroups` → `ColumnarSubgroup`. */
export function mapSubgroupRecord(s: DbRow): ColumnarSubgroup {
  return {
    id: s.id,
    name: s.name,
    displayOrder: Number(s.display_order),
  };
}

/**
 * R15: sincroniza el nombre de las filas de gasto con `categories`.
 * No incrementa `revision` ni toca `updated_at`.
 */
export async function syncExpenseRowNames(planId: string): Promise<void> {
  await sql`
    UPDATE columnar_plan_rows r
    SET name = c.name,
        name_normalized = lower(btrim(regexp_replace(c.name, '[[:space:]]+', ' ', 'g')))
    FROM categories c
    WHERE r.plan_id = ${planId}
      AND r.category_id = c.id
      AND r.name <> c.name
  `;
}

/** Plan + subgrupos + filas + celdas, o `null` si el plan no existe. */
export async function loadPlanDetail(
  planId: string
): Promise<ColumnarPlanDetail | null> {
  const planRows = await sql`
    SELECT id, name, start_month_key, month_count, initial_balance,
           view_state, revision, updated_at
    FROM columnar_plans
    WHERE id = ${planId}
  `;
  if (planRows.length === 0) return null;

  const [subgroupRows, rowRows, cellRows] = await Promise.all([
    sql`
      SELECT id, name, display_order
      FROM columnar_plan_subgroups
      WHERE plan_id = ${planId}
      ORDER BY display_order, name
    `,
    sql`
      SELECT id, section, name, category_id, subgroup_id, display_order,
             is_hidden, initial_balance
      FROM columnar_plan_rows
      WHERE plan_id = ${planId}
      ORDER BY display_order, created_at
    `,
    sql`
      SELECT c.row_id, c.month_key, c.payment_type, c.amount
      FROM columnar_plan_cells c
      JOIN columnar_plan_rows r ON r.id = c.row_id
      WHERE r.plan_id = ${planId}
    `,
  ]);

  const plan = mapPlanRow(planRows[0]);

  const subgroups = (subgroupRows as DbRow[]).map(mapSubgroupRecord);
  const rows = (rowRows as DbRow[]).map(mapRowRecord);

  const cells: ColumnarCell[] = (cellRows as DbRow[]).map((c) => ({
    rowId: c.row_id,
    monthKey: Number(c.month_key),
    paymentType: c.payment_type === 'credit' ? 'credit' : 'debit',
    amount: String(c.amount),
  }));

  return { plan, subgroups, rows, cells };
}

/**
 * R5: incrementa `revision` y `updated_at`; `conflict` es true si
 * `baseRevision` no coincide con la revisión previa. Devuelve `null` si el
 * plan no existe.
 */
export async function bumpRevision(
  planId: string,
  baseRevision: number
): Promise<{ revision: number; conflict: boolean } | null> {
  const rows = await sql`
    WITH prev AS (
      SELECT revision FROM columnar_plans WHERE id = ${planId}
    )
    UPDATE columnar_plans p
    SET revision = p.revision + 1, updated_at = now()
    FROM prev
    WHERE p.id = ${planId}
    RETURNING p.revision AS revision, prev.revision AS previous_revision
  `;
  if (rows.length === 0) return null;
  return {
    revision: Number(rows[0].revision),
    conflict: Number(rows[0].previous_revision) !== baseRevision,
  };
}
