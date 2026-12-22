import { sql } from '@/lib/db';
import {
  apiError,
  internalError,
  isUniqueViolation,
  parsePlanId,
  readJsonBody,
  validationError,
} from '@/lib/columnar-plan/api-errors';
import { normalizeName } from '@/lib/columnar-plan/names';
import { putCellsSchema } from '@/types/columnar-plan';
import { NextResponse } from 'next/server';

type Ctx = { params: Promise<{ id: string }> };

export async function PUT(request: Request, { params }: Ctx) {
  try {
    const parsedId = parsePlanId((await params).id);
    if (!parsedId.ok) return parsedId.response;
    const id = parsedId.id;

    const parsed = putCellsSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) return validationError(parsed.error);
    const { baseRevision, changes, createRows = [] } = parsed.data;

    // Una celda solo puede aparecer una vez por sentencia: gana el último.
    const byCell = new Map<string, (typeof changes)[number]>();
    for (const c of changes)
      byCell.set(`${c.rowId}:${c.monthKey}:${c.paymentType}`, c);
    const unique = Array.from(byCell.values());

    const sectionCount: Record<string, number> = {};
    const newRows = createRows.map((r) => {
      const ord =
        (sectionCount[r.section] = (sectionCount[r.section] ?? 0) + 1) - 1;
      return {
        id: r.id,
        section: r.section,
        name: r.section === 'expense' ? '' : r.name,
        normalized: r.section === 'expense' ? '' : normalizeName(r.name),
        categoryId: r.section === 'expense' ? r.categoryId : '',
        ord,
      };
    });

    // Una sola sentencia con CTEs → atómica (R2). Las filas nuevas se insertan
    // antes de las celdas; lo ajeno al plan, lo que está fuera de rango y los
    // negativos en filas que no son de ahorro se descartan.
    const rows = await sql`
      WITH prev AS (
        SELECT revision, start_month_key, month_count
        FROM columnar_plans WHERE id = ${id}
      ),
      new_rows AS (
        INSERT INTO columnar_plan_rows (
          id, plan_id, section, name, name_normalized, category_id,
          display_order
        )
        SELECT r.id::uuid, ${id}::uuid, r.section,
               COALESCE(c.name, r.name),
               CASE WHEN c.id IS NULL THEN r.name_normalized
                    ELSE lower(btrim(regexp_replace(c.name, '[[:space:]]+', ' ', 'g')))
               END,
               c.id,
               COALESCE((
                 SELECT MAX(x.display_order) + 1
                 FROM columnar_plan_rows x
                 WHERE x.plan_id = ${id}::uuid AND x.section = r.section
               ), 0) + r.ord
        FROM prev
        CROSS JOIN unnest(
          ${newRows.map((r) => r.id)}::text[],
          ${newRows.map((r) => r.section)}::text[],
          ${newRows.map((r) => r.name)}::text[],
          ${newRows.map((r) => r.normalized)}::text[],
          ${newRows.map((r) => r.categoryId)}::text[],
          ${newRows.map((r) => r.ord)}::int[]
        ) AS r(id, section, name, name_normalized, category_id, ord)
        LEFT JOIN categories c ON c.id = NULLIF(r.category_id, '')::uuid
        WHERE r.section <> 'expense' OR c.id IS NOT NULL
        ON CONFLICT (id) DO NOTHING
        RETURNING id, section
      ),
      plan_rows AS (
        SELECT id, section FROM columnar_plan_rows WHERE plan_id = ${id}::uuid
        UNION
        SELECT id, section FROM new_rows
      ),
      valid AS (
        SELECT t.row_id::uuid AS row_id, t.month_key,
               t.payment_type, t.amount::numeric AS amount
        FROM unnest(
          ${unique.map((c) => c.rowId)}::text[],
          ${unique.map((c) => c.monthKey)}::int[],
          ${unique.map((c) => c.paymentType)}::text[],
          ${unique.map((c) => c.amount)}::text[]
        ) AS t(row_id, month_key, payment_type, amount)
        JOIN plan_rows pr ON pr.id = t.row_id::uuid
        CROSS JOIN prev
        WHERE t.month_key BETWEEN prev.start_month_key
          AND prev.start_month_key + prev.month_count - 1
          AND (t.payment_type = 'debit' OR pr.section = 'expense')
          AND (t.amount::numeric >= 0 OR pr.section = 'saving')
      ),
      upserted AS (
        INSERT INTO columnar_plan_cells (row_id, month_key, payment_type, amount)
        SELECT row_id, month_key, payment_type, amount FROM valid WHERE amount <> 0
        ON CONFLICT (row_id, month_key, payment_type)
        DO UPDATE SET amount = EXCLUDED.amount
        RETURNING row_id
      ),
      removed AS (
        DELETE FROM columnar_plan_cells c
        USING valid v
        WHERE v.amount = 0 AND c.row_id = v.row_id
          AND c.month_key = v.month_key AND c.payment_type = v.payment_type
        RETURNING c.row_id
      ),
      bump AS (
        UPDATE columnar_plans p
        SET revision = p.revision + 1, updated_at = now()
        FROM prev
        WHERE p.id = ${id}::uuid
        RETURNING p.revision, prev.revision AS previous_revision
      )
      SELECT bump.revision, bump.previous_revision,
             (SELECT COUNT(*) FROM valid) AS valid_count
      FROM bump
    `;

    if (rows.length === 0) return apiError(404, 'PLAN_NOT_FOUND');
    const skipped = unique.length - Number(rows[0].valid_count);
    return NextResponse.json({
      revision: Number(rows[0].revision),
      conflict: Number(rows[0].previous_revision) !== baseRevision,
      applied: unique.length - skipped,
      skipped,
    });
  } catch (error) {
    if (isUniqueViolation(error)) {
      return apiError(
        409,
        'NAME_TAKEN',
        'Ya existe una fila con ese nombre',
        'name'
      );
    }
    return internalError(error);
  }
}
