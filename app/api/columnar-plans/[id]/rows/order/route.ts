import { sql } from '@/lib/db';
import {
  apiError,
  internalError,
  parsePlanId,
  readJsonBody,
  validationError,
} from '@/lib/columnar-plan/api-errors';
import { reorderRowsSchema } from '@/types/columnar-plan';
import { NextResponse } from 'next/server';

type Ctx = { params: Promise<{ id: string }> };
type DbRow = Record<string, any>;

export async function PUT(request: Request, { params }: Ctx) {
  try {
    const parsedId = parsePlanId((await params).id);
    if (!parsedId.ok) return parsedId.response;
    const id = parsedId.id;

    const parsed = reorderRowsSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) return validationError(parsed.error);
    const { baseRevision, items } = parsed.data;

    // Última aparición de cada fila gana.
    const byRow = new Map(items.map((i) => [i.rowId, i]));
    const unique = Array.from(byRow.values());

    const [planRows, rowRows, subgroupRows] = (await Promise.all([
      sql`SELECT id FROM columnar_plans WHERE id = ${id}::uuid`,
      sql`SELECT id, section FROM columnar_plan_rows WHERE plan_id = ${id}::uuid`,
      sql`SELECT id FROM columnar_plan_subgroups WHERE plan_id = ${id}::uuid`,
    ])) as DbRow[][];
    if (planRows.length === 0) return apiError(404, 'PLAN_NOT_FOUND');

    const sectionById = new Map(rowRows.map((r) => [String(r.id), r.section]));
    const subgroupIds = new Set(subgroupRows.map((s) => String(s.id)));
    for (const item of unique) {
      const section = sectionById.get(item.rowId);
      if (!section) return apiError(404, 'ROW_NOT_FOUND');
      if (item.subgroupId !== null) {
        if (section !== 'expense') {
          return apiError(
            400,
            'VALIDATION',
            'Solo las filas de Gastos admiten subgrupo',
            'items.subgroupId'
          );
        }
        if (!subgroupIds.has(item.subgroupId)) {
          return apiError(404, 'SUBGROUP_NOT_FOUND');
        }
      }
    }

    // Un solo lote atómico: orden + subgrupo + revisión.
    const rows = (await sql`
      WITH prev AS (
        SELECT revision FROM columnar_plans WHERE id = ${id}::uuid
      ),
      upd AS (
        UPDATE columnar_plan_rows r
        SET display_order = t.display_order,
            subgroup_id = NULLIF(t.subgroup_id, '')::uuid
        FROM unnest(
          ${unique.map((i) => i.rowId)}::text[],
          ${unique.map((i) => i.displayOrder)}::int[],
          ${unique.map((i) => i.subgroupId ?? '')}::text[]
        ) AS t(row_id, display_order, subgroup_id)
        WHERE r.id = t.row_id::uuid AND r.plan_id = ${id}::uuid
        RETURNING r.id
      ),
      bump AS (
        UPDATE columnar_plans p
        SET revision = p.revision + 1, updated_at = now()
        FROM prev
        WHERE p.id = ${id}::uuid
        RETURNING p.revision, prev.revision AS previous_revision
      )
      SELECT bump.revision, bump.previous_revision,
             (SELECT COUNT(*) FROM upd) AS updated_count
      FROM bump
    `) as DbRow[];
    if (rows.length === 0) return apiError(404, 'PLAN_NOT_FOUND');

    return NextResponse.json({
      revision: Number(rows[0].revision),
      conflict: Number(rows[0].previous_revision) !== baseRevision,
    });
  } catch (error) {
    return internalError(error);
  }
}
