import { sql } from '@/lib/db';
import {
  apiError,
  internalError,
  parsePlanId,
  readJsonBody,
  validationError,
} from '@/lib/columnar-plan/api-errors';
import { mapPlanRow } from '@/lib/columnar-plan/db';
import {
  COLUMNAR_LIMITS,
  deleteMonthQuerySchema,
  monthsOpSchema,
} from '@/types/columnar-plan';
import { NextResponse } from 'next/server';

type Ctx = { params: Promise<{ id: string }> };
type DbRow = Record<string, any>;

async function readBounds(planId: string) {
  const rows = (await sql`
    SELECT start_month_key, month_count FROM columnar_plans
    WHERE id = ${planId}
  `) as DbRow[];
  if (rows.length === 0) return null;
  return {
    start: Number(rows[0].start_month_key),
    count: Number(rows[0].month_count),
  };
}

// Cada escritura cambia el rango y hace revision + 1 / updated_at = now() en la
// misma sentencia (misma semántica que `bumpRevision`, pero atómica con el
// cambio de meses). El `BETWEEN` es el último resguardo ante carreras.
function respond(rows: DbRow[]) {
  if (rows.length === 0) return apiError(409, 'MONTH_LIMIT');
  const plan = mapPlanRow(rows[0]);
  return {
    plan,
    revision: plan.revision,
    conflict: false as boolean,
    previous: Number(rows[0].previous_revision),
    copied: rows[0].copied_cells as unknown,
  };
}

export async function POST(request: Request, { params }: Ctx) {
  try {
    const parsedId = parsePlanId((await params).id);
    if (!parsedId.ok) return parsedId.response;
    const id = parsedId.id;

    const parsed = monthsOpSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) return validationError(parsed.error);
    const body = parsed.data;

    const bounds = await readBounds(id);
    if (!bounds) return apiError(404, 'PLAN_NOT_FOUND');
    const { start, count } = bounds;
    const end = start + count - 1;

    const added = body.op === 'appendYear' ? 12 : 1; // append, prepend, duplicateToNext
    if (count + added > COLUMNAR_LIMITS.MAX_MONTHS) {
      return apiError(409, 'MONTH_LIMIT');
    }

    let rows: DbRow[];
    if (body.op === 'duplicateToNext') {
      if (body.sourceMonthKey < start || body.sourceMonthKey > end) {
        return apiError(
          400,
          'VALIDATION',
          'El mes de origen está fuera del rango del plan',
          'sourceMonthKey'
        );
      }
      const newKey = end + 1;
      rows = (await sql`
        WITH prev AS (
          SELECT revision FROM columnar_plans WHERE id = ${id}
        ),
        upd AS (
          UPDATE columnar_plans p
          SET month_count = p.month_count + ${added}::int,
              revision = p.revision + 1,
              updated_at = now()
          FROM prev
          WHERE p.id = ${id}
            AND p.month_count + ${added}::int <= ${COLUMNAR_LIMITS.MAX_MONTHS}
          RETURNING p.id, p.name, p.start_month_key, p.month_count,
                    p.initial_balance, p.view_state, p.revision, p.updated_at,
                    prev.revision AS previous_revision
        ),
        copied AS (
          INSERT INTO columnar_plan_cells (
            row_id, month_key, payment_type, amount
          )
          SELECT c.row_id, ${newKey}::int, c.payment_type, c.amount
          FROM columnar_plan_cells c
          JOIN columnar_plan_rows r ON r.id = c.row_id
          WHERE r.plan_id = ${id}
            AND c.month_key = ${body.sourceMonthKey}::int
            AND EXISTS (SELECT 1 FROM upd)
          RETURNING row_id, month_key, payment_type, amount
        )
        SELECT upd.*,
          (SELECT COALESCE(
             json_agg(json_build_object(
               'rowId', copied.row_id,
               'monthKey', copied.month_key,
               'paymentType', copied.payment_type,
               'amount', copied.amount::text)),
             '[]'::json)
           FROM copied) AS copied_cells
        FROM upd
      `) as DbRow[];
    } else {
      const startDelta = body.op === 'prepend' ? -1 : 0;
      rows = (await sql`
        WITH prev AS (
          SELECT revision FROM columnar_plans WHERE id = ${id}
        )
        UPDATE columnar_plans p
        SET start_month_key = p.start_month_key + ${startDelta}::int,
            month_count = p.month_count + ${added}::int,
            revision = p.revision + 1,
            updated_at = now()
        FROM prev
        WHERE p.id = ${id}
          AND p.month_count + ${added}::int <= ${COLUMNAR_LIMITS.MAX_MONTHS}
        RETURNING p.id, p.name, p.start_month_key, p.month_count,
                  p.initial_balance, p.view_state, p.revision, p.updated_at,
                  prev.revision AS previous_revision
      `) as DbRow[];
    }

    const result = respond(rows);
    if (result instanceof NextResponse) return result;
    return NextResponse.json({
      plan: result.plan,
      revision: result.revision,
      conflict: result.previous !== body.baseRevision,
      ...(body.op === 'duplicateToNext' ? { cells: result.copied } : {}),
    });
  } catch (error) {
    return internalError(error);
  }
}

export async function DELETE(request: Request, { params }: Ctx) {
  try {
    const parsedId = parsePlanId((await params).id);
    if (!parsedId.ok) return parsedId.response;
    const id = parsedId.id;

    const url = new URL(request.url);
    const parsed = deleteMonthQuerySchema.safeParse({
      position: url.searchParams.get('position') ?? undefined,
      baseRevision: url.searchParams.get('baseRevision') ?? undefined,
    });
    if (!parsed.success) return validationError(parsed.error);
    const { position, baseRevision } = parsed.data;

    const startDelta = position === 'first' ? 1 : 0;

    const rows = (await sql`
      WITH prev AS (
        SELECT revision, start_month_key, month_count
        FROM columnar_plans WHERE id = ${id}
      ),
      upd AS (
        UPDATE columnar_plans p
        SET start_month_key = p.start_month_key + ${startDelta}::int,
            month_count = p.month_count + ${-1}::int,
            revision = p.revision + 1,
            updated_at = now()
        FROM prev
        WHERE p.id = ${id} AND p.month_count > 1
        RETURNING p.id, p.name, p.start_month_key, p.month_count,
                  p.initial_balance, p.view_state, p.revision, p.updated_at,
                  prev.revision AS previous_revision
      ),
      del AS (
        DELETE FROM columnar_plan_cells c
        USING columnar_plan_rows r, prev
        WHERE r.id = c.row_id
          AND r.plan_id = ${id}
          AND c.month_key = CASE WHEN ${position}::text = 'first'
                THEN prev.start_month_key
                ELSE prev.start_month_key + prev.month_count - 1 END
          AND EXISTS (SELECT 1 FROM upd)
        RETURNING c.row_id
      )
      SELECT * FROM upd
    `) as DbRow[];
    if (rows.length === 0) {
      // Sin filas: el plan no existe o ya tiene un solo mes.
      return (await readBounds(id))
        ? apiError(409, 'LAST_MONTH')
        : apiError(404, 'PLAN_NOT_FOUND');
    }

    const plan = mapPlanRow(rows[0]);
    return NextResponse.json({
      plan,
      revision: plan.revision,
      conflict: Number(rows[0].previous_revision) !== baseRevision,
    });
  } catch (error) {
    return internalError(error);
  }
}
