import { sql } from '@/lib/db';
import {
  apiError,
  internalError,
  isUniqueViolation,
  parsePlanId,
  validationError,
} from '@/lib/columnar-plan/api-errors';
import { mapPlanRow } from '@/lib/columnar-plan/db';
import { normalizeName, proposeCopyName } from '@/lib/columnar-plan/names';
import { duplicatePlanSchema } from '@/types/columnar-plan';
import { NextResponse } from 'next/server';

type Ctx = { params: Promise<{ id: string }> };

const nameTaken = () =>
  apiError(409, 'NAME_TAKEN', 'Ya existe un plan con ese nombre', 'name');

export async function POST(request: Request, { params }: Ctx) {
  try {
    const parsedId = parsePlanId((await params).id);
    if (!parsedId.ok) return parsedId.response;
    const sourceId = parsedId.id;

    // El cuerpo es opcional: sin él se propone "<nombre> (copia)".
    const text = await request.text();
    let raw: unknown = {};
    if (text.trim() !== '') {
      try {
        raw = JSON.parse(text);
      } catch {
        raw = undefined;
      }
    }
    const parsed = duplicatePlanSchema.safeParse(raw);
    if (!parsed.success) return validationError(parsed.error);

    const plans = (await sql`
      SELECT id, name FROM columnar_plans
    `) as { id: string; name: string }[];
    const source = plans.find((p) => p.id === sourceId);
    if (!source) return apiError(404, 'PLAN_NOT_FOUND');

    const name =
      parsed.data.name ??
      proposeCopyName(
        source.name,
        plans.map((p) => p.name)
      );
    const newPlanId = crypto.randomUUID();

    // Una sola sentencia: o se copia todo o nada. Las filas y subgrupos nuevos
    // reciben UUID propio; las celdas siguen a su fila por `row_map`.
    const rows = (await sql`
      WITH new_plan AS (
        INSERT INTO columnar_plans (
          id, name, name_normalized, start_month_key, month_count,
          initial_balance, view_state
        )
        SELECT ${newPlanId}::uuid, ${name}, ${normalizeName(name)},
               src.start_month_key, src.month_count, src.initial_balance,
               src.view_state
        FROM columnar_plans src
        WHERE src.id = ${sourceId}
        ON CONFLICT (name_normalized) DO NOTHING
        RETURNING id, name, start_month_key, month_count, initial_balance,
                  view_state, revision, updated_at
      ),
      subgroup_map AS (
        SELECT s.id AS old_id, gen_random_uuid() AS new_id
        FROM columnar_plan_subgroups s, new_plan
        WHERE s.plan_id = ${sourceId}
      ),
      new_subgroups AS (
        INSERT INTO columnar_plan_subgroups (
          id, plan_id, name, name_normalized, display_order
        )
        SELECT m.new_id, np.id, s.name, s.name_normalized, s.display_order
        FROM subgroup_map m
        JOIN columnar_plan_subgroups s ON s.id = m.old_id
        CROSS JOIN new_plan np
        RETURNING id
      ),
      row_map AS (
        SELECT r.id AS old_id, gen_random_uuid() AS new_id
        FROM columnar_plan_rows r, new_plan
        WHERE r.plan_id = ${sourceId}
      ),
      new_rows AS (
        INSERT INTO columnar_plan_rows (
          id, plan_id, section, name, name_normalized, category_id,
          subgroup_id, display_order, is_hidden, initial_balance
        )
        SELECT m.new_id, np.id, r.section, r.name, r.name_normalized,
               r.category_id, sm.new_id, r.display_order, r.is_hidden,
               r.initial_balance
        FROM row_map m
        JOIN columnar_plan_rows r ON r.id = m.old_id
        CROSS JOIN new_plan np
        LEFT JOIN subgroup_map sm ON sm.old_id = r.subgroup_id
        RETURNING id
      ),
      new_cells AS (
        INSERT INTO columnar_plan_cells (
          row_id, month_key, payment_type, amount
        )
        SELECT m.new_id, c.month_key, c.payment_type, c.amount
        FROM columnar_plan_cells c
        JOIN row_map m ON m.old_id = c.row_id
        RETURNING row_id
      )
      SELECT * FROM new_plan
    `) as Record<string, any>[];

    if (rows.length === 0) return nameTaken();
    return NextResponse.json({ plan: mapPlanRow(rows[0]) }, { status: 201 });
  } catch (error) {
    if (isUniqueViolation(error)) return nameTaken();
    return internalError(error);
  }
}
