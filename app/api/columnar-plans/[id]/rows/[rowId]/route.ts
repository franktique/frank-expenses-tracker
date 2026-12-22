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
import { mapRowRecord } from '@/lib/columnar-plan/db';
import { normalizeName } from '@/lib/columnar-plan/names';
import { baseRevisionQuerySchema, patchRowSchema } from '@/types/columnar-plan';
import { NextResponse } from 'next/server';

type Ctx = { params: Promise<{ id: string; rowId: string }> };
type DbRow = Record<string, any>;

export async function PATCH(request: Request, { params }: Ctx) {
  try {
    const { id: rawId, rowId } = await params;
    const parsedId = parsePlanId(rawId);
    if (!parsedId.ok) return parsedId.response;
    const id = parsedId.id;
    if (!isUuid(rowId)) return apiError(404, 'ROW_NOT_FOUND');

    const parsed = patchRowSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) return validationError(parsed.error);
    const body = parsed.data;

    const existing = (await sql`
      SELECT id, section FROM columnar_plan_rows
      WHERE id = ${rowId}::uuid AND plan_id = ${id}::uuid
    `) as DbRow[];
    if (existing.length === 0) return apiError(404, 'ROW_NOT_FOUND');
    const section = existing[0].section as string;

    if (body.name !== undefined && section === 'expense') {
      return apiError(
        400,
        'VALIDATION',
        'Las filas de Gastos toman el nombre de su categoría',
        'name'
      );
    }
    if (body.initialBalance !== undefined && section !== 'saving') {
      return apiError(
        400,
        'VALIDATION',
        'Solo las filas de Ahorros admiten saldo inicial',
        'initialBalance'
      );
    }
    const subgroupProvided = body.subgroupId !== undefined;
    const subgroupId = body.subgroupId ?? null;
    if (subgroupProvided && subgroupId !== null) {
      if (section !== 'expense') {
        return apiError(
          400,
          'VALIDATION',
          'Solo las filas de Gastos admiten subgrupo',
          'subgroupId'
        );
      }
      const sg = (await sql`
        SELECT id FROM columnar_plan_subgroups
        WHERE id = ${subgroupId}::uuid AND plan_id = ${id}::uuid
      `) as DbRow[];
      if (sg.length === 0) return apiError(404, 'SUBGROUP_NOT_FOUND');
    }

    const name = body.name ?? null;
    const normalized =
      body.name !== undefined ? normalizeName(body.name) : null;
    const isHidden = body.isHidden ?? null;
    const initialBalance = body.initialBalance ?? null;

    // Sentinel: cada campo ausente conserva su valor (COALESCE / CASE).
    const rows = (await sql`
      WITH prev AS (
        SELECT revision FROM columnar_plans WHERE id = ${id}::uuid
      ),
      upd AS (
        UPDATE columnar_plan_rows r
        SET name = COALESCE(${name}::text, r.name),
            name_normalized = COALESCE(${normalized}::text, r.name_normalized),
            is_hidden = COALESCE(${isHidden}::boolean, r.is_hidden),
            initial_balance = COALESCE(${initialBalance}::numeric, r.initial_balance),
            subgroup_id = CASE WHEN ${subgroupProvided}::boolean
                               THEN ${subgroupId}::uuid
                               ELSE r.subgroup_id END
        WHERE r.id = ${rowId}::uuid AND r.plan_id = ${id}::uuid
        RETURNING r.id, r.section, r.name, r.category_id, r.subgroup_id,
                  r.display_order, r.is_hidden, r.initial_balance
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
    if (rows.length === 0) return apiError(404, 'ROW_NOT_FOUND');

    return NextResponse.json({
      row: mapRowRecord(rows[0]),
      revision: Number(rows[0].revision),
      conflict: Number(rows[0].previous_revision) !== body.baseRevision,
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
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

export async function DELETE(request: Request, { params }: Ctx) {
  try {
    const { id: rawId, rowId } = await params;
    const parsedId = parsePlanId(rawId);
    if (!parsedId.ok) return parsedId.response;
    const id = parsedId.id;
    if (!isUuid(rowId)) return apiError(404, 'ROW_NOT_FOUND');

    const parsed = baseRevisionQuerySchema.safeParse({
      baseRevision:
        new URL(request.url).searchParams.get('baseRevision') ?? undefined,
    });
    if (!parsed.success) return validationError(parsed.error);

    // Las celdas se borran por ON DELETE CASCADE.
    const rows = (await sql`
      WITH prev AS (
        SELECT revision FROM columnar_plans WHERE id = ${id}::uuid
      ),
      del AS (
        DELETE FROM columnar_plan_rows
        WHERE id = ${rowId}::uuid AND plan_id = ${id}::uuid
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
    if (rows.length === 0) return apiError(404, 'ROW_NOT_FOUND');

    return NextResponse.json({
      revision: Number(rows[0].revision),
      conflict: Number(rows[0].previous_revision) !== parsed.data.baseRevision,
    });
  } catch (error) {
    return internalError(error);
  }
}
