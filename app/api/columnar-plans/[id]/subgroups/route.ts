import { sql } from '@/lib/db';
import {
  apiError,
  internalError,
  isUniqueViolation,
  parsePlanId,
  readJsonBody,
  validationError,
} from '@/lib/columnar-plan/api-errors';
import { mapSubgroupRecord } from '@/lib/columnar-plan/db';
import { normalizeName } from '@/lib/columnar-plan/names';
import { createSubgroupSchema } from '@/types/columnar-plan';
import { NextResponse } from 'next/server';

type Ctx = { params: Promise<{ id: string }> };
type DbRow = Record<string, any>;

export async function POST(request: Request, { params }: Ctx) {
  try {
    const parsedId = parsePlanId((await params).id);
    if (!parsedId.ok) return parsedId.response;
    const id = parsedId.id;

    const parsed = createSubgroupSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) return validationError(parsed.error);
    const { baseRevision, name } = parsed.data;
    const normalized = normalizeName(name);

    const rows = (await sql`
      WITH prev AS (
        SELECT revision FROM columnar_plans WHERE id = ${id}::uuid
      ),
      ins AS (
        INSERT INTO columnar_plan_subgroups (
          plan_id, name, name_normalized, display_order
        )
        SELECT ${id}::uuid, ${name}::text, ${normalized}::text,
               COALESCE((
                 SELECT MAX(x.display_order) + 1
                 FROM columnar_plan_subgroups x
                 WHERE x.plan_id = ${id}::uuid
               ), 0)
        FROM prev
        RETURNING id, name, display_order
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
        subgroup: mapSubgroupRecord(rows[0]),
        revision: Number(rows[0].revision),
        conflict: Number(rows[0].previous_revision) !== baseRevision,
      },
      { status: 201 }
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      return apiError(
        409,
        'NAME_TAKEN',
        'Ya existe un subgrupo con ese nombre',
        'name'
      );
    }
    return internalError(error);
  }
}
