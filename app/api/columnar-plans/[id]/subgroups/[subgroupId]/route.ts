import { sql } from '@/lib/db';
import {
  apiError,
  internalError,
  isUniqueViolation,
  isUuid,
  parsePlanId,
  readJsonBody,
  validationError,
} from '@/lib/columnar-plan/api-errors';
import { mapSubgroupRecord } from '@/lib/columnar-plan/db';
import { normalizeName } from '@/lib/columnar-plan/names';
import {
  baseRevisionQuerySchema,
  patchSubgroupSchema,
} from '@/types/columnar-plan';
import { NextResponse } from 'next/server';

type Ctx = { params: Promise<{ id: string; subgroupId: string }> };
type DbRow = Record<string, any>;

export async function PATCH(request: Request, { params }: Ctx) {
  try {
    const { id: rawId, subgroupId } = await params;
    const parsedId = parsePlanId(rawId);
    if (!parsedId.ok) return parsedId.response;
    const id = parsedId.id;
    if (!isUuid(subgroupId)) return apiError(404, 'SUBGROUP_NOT_FOUND');

    const parsed = patchSubgroupSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) return validationError(parsed.error);
    const body = parsed.data;
    const name = body.name ?? null;
    const normalized =
      body.name !== undefined ? normalizeName(body.name) : null;
    const displayOrder = body.displayOrder ?? null;

    // El UNIQUE (plan_id, name_normalized) no se compara consigo mismo: al
    // renombrar solo choca contra OTROS subgrupos.
    const rows = (await sql`
      WITH prev AS (
        SELECT revision FROM columnar_plans WHERE id = ${id}::uuid
      ),
      upd AS (
        UPDATE columnar_plan_subgroups s
        SET name = COALESCE(${name}::text, s.name),
            name_normalized = COALESCE(${normalized}::text, s.name_normalized),
            display_order = COALESCE(${displayOrder}::int, s.display_order)
        WHERE s.id = ${subgroupId}::uuid AND s.plan_id = ${id}::uuid
        RETURNING s.id, s.name, s.display_order
      ),
      bump AS (
        UPDATE columnar_plans p
        SET revision = p.revision + 1, updated_at = now()
        FROM prev
        WHERE p.id = ${id}::uuid AND EXISTS (SELECT 1 FROM upd)
        RETURNING p.revision, prev.revision AS previous_revision
      )
      SELECT upd.*, bump.revision, bump.previous_revision
      FROM upd CROSS JOIN bump
    `) as DbRow[];
    if (rows.length === 0) return apiError(404, 'SUBGROUP_NOT_FOUND');

    return NextResponse.json({
      subgroup: mapSubgroupRecord(rows[0]),
      revision: Number(rows[0].revision),
      conflict: Number(rows[0].previous_revision) !== body.baseRevision,
    });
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

export async function DELETE(request: Request, { params }: Ctx) {
  try {
    const { id: rawId, subgroupId } = await params;
    const parsedId = parsePlanId(rawId);
    if (!parsedId.ok) return parsedId.response;
    const id = parsedId.id;
    if (!isUuid(subgroupId)) return apiError(404, 'SUBGROUP_NOT_FOUND');

    const parsed = baseRevisionQuerySchema.safeParse({
      baseRevision:
        new URL(request.url).searchParams.get('baseRevision') ?? undefined,
    });
    if (!parsed.success) return validationError(parsed.error);

    // Las filas quedan sin subgrupo por ON DELETE SET NULL.
    const rows = (await sql`
      WITH prev AS (
        SELECT revision FROM columnar_plans WHERE id = ${id}::uuid
      ),
      del AS (
        DELETE FROM columnar_plan_subgroups
        WHERE id = ${subgroupId}::uuid AND plan_id = ${id}::uuid
        RETURNING id
      ),
      bump AS (
        UPDATE columnar_plans p
        SET revision = p.revision + 1, updated_at = now()
        FROM prev
        WHERE p.id = ${id}::uuid AND EXISTS (SELECT 1 FROM del)
        RETURNING p.revision, prev.revision AS previous_revision
      )
      SELECT bump.revision, bump.previous_revision FROM bump
    `) as DbRow[];
    if (rows.length === 0) return apiError(404, 'SUBGROUP_NOT_FOUND');

    return NextResponse.json({
      revision: Number(rows[0].revision),
      conflict: Number(rows[0].previous_revision) !== parsed.data.baseRevision,
    });
  } catch (error) {
    return internalError(error);
  }
}
