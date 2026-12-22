import { sql } from '@/lib/db';
import {
  apiError,
  internalError,
  isUniqueViolation,
  parsePlanId,
  readJsonBody,
  validationError,
} from '@/lib/columnar-plan/api-errors';
import { mapRowRecord } from '@/lib/columnar-plan/db';
import { normalizeName } from '@/lib/columnar-plan/names';
import { createRowSchema } from '@/types/columnar-plan';
import { NextResponse } from 'next/server';

type Ctx = { params: Promise<{ id: string }> };
type DbRow = Record<string, any>;

export async function POST(request: Request, { params }: Ctx) {
  let isExpense = false;
  try {
    const parsedId = parsePlanId((await params).id);
    if (!parsedId.ok) return parsedId.response;
    const id = parsedId.id;

    const parsed = createRowSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) return validationError(parsed.error);
    const body = parsed.data;
    isExpense = body.section === 'expense';

    const plan = (await sql`
      SELECT id FROM columnar_plans WHERE id = ${id}::uuid
    `) as DbRow[];
    if (plan.length === 0) return apiError(404, 'PLAN_NOT_FOUND');

    let name: string;
    let categoryId: string | null = null;
    let subgroupId: string | null = null;
    if (body.section === 'expense') {
      const cat = (await sql`
        SELECT id, name FROM categories WHERE id = ${body.categoryId}::uuid
      `) as DbRow[];
      if (cat.length === 0) {
        return apiError(
          400,
          'VALIDATION',
          'La categoría no existe',
          'categoryId'
        );
      }
      name = String(cat[0].name);
      categoryId = body.categoryId;
      subgroupId = body.subgroupId ?? null;
      if (subgroupId) {
        const sg = (await sql`
          SELECT id FROM columnar_plan_subgroups
          WHERE id = ${subgroupId}::uuid AND plan_id = ${id}::uuid
        `) as DbRow[];
        if (sg.length === 0) return apiError(404, 'SUBGROUP_NOT_FOUND');
      }
    } else {
      name = body.name;
    }
    const normalized = normalizeName(name);

    // Una sola sentencia: inserta al final de la sección y sube la revisión.
    const rows = (await sql`
      WITH prev AS (
        SELECT revision FROM columnar_plans WHERE id = ${id}::uuid
      ),
      ins AS (
        INSERT INTO columnar_plan_rows (
          plan_id, section, name, name_normalized, category_id, subgroup_id,
          display_order
        )
        SELECT ${id}::uuid, ${body.section}::text, ${name}::text,
               ${normalized}::text, ${categoryId}::uuid, ${subgroupId}::uuid,
               COALESCE((
                 SELECT MAX(x.display_order) + 1
                 FROM columnar_plan_rows x
                 WHERE x.plan_id = ${id}::uuid AND x.section = ${body.section}::text
               ), 0)
        FROM prev
        RETURNING id, section, name, category_id, subgroup_id, display_order,
                  is_hidden, initial_balance
      ),
      bump AS (
        UPDATE columnar_plans p
        SET revision = p.revision + 1, updated_at = now()
        FROM prev
        WHERE p.id = ${id}::uuid AND EXISTS (SELECT 1 FROM ins)
        RETURNING p.revision, prev.revision AS previous_revision
      )
      SELECT ins.*, bump.revision, bump.previous_revision
      FROM ins CROSS JOIN bump
    `) as DbRow[];
    if (rows.length === 0) return apiError(404, 'PLAN_NOT_FOUND');

    return NextResponse.json(
      {
        row: mapRowRecord(rows[0]),
        revision: Number(rows[0].revision),
        conflict: Number(rows[0].previous_revision) !== body.baseRevision,
      },
      { status: 201 }
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      const constraint = String((error as { constraint?: unknown }).constraint);
      if (isExpense || /category/.test(constraint)) {
        return apiError(
          409,
          'CATEGORY_ALREADY_IN_PLAN',
          undefined,
          'categoryId'
        );
      }
      return apiError(
        409,
        'NAME_TAKEN',
        'Ya existe un concepto con ese nombre en esta sección',
        'name'
      );
    }
    return internalError(error);
  }
}
