import { sql } from '@/lib/db';
import {
  apiError,
  internalError,
  isUniqueViolation,
  parsePlanId,
  readJsonBody,
  validationError,
} from '@/lib/columnar-plan/api-errors';
import {
  loadPlanDetail,
  mapPlanRow,
  syncExpenseRowNames,
} from '@/lib/columnar-plan/db';
import { normalizeName } from '@/lib/columnar-plan/names';
import { patchPlanSchema } from '@/types/columnar-plan';
import { NextResponse } from 'next/server';

type Ctx = { params: Promise<{ id: string }> };

const nameTaken = () =>
  apiError(409, 'NAME_TAKEN', 'Ya existe un plan con ese nombre', 'name');

export async function GET(_request: Request, { params }: Ctx) {
  try {
    const parsed = parsePlanId((await params).id);
    if (!parsed.ok) return parsed.response;

    await syncExpenseRowNames(parsed.id);
    const detail = await loadPlanDetail(parsed.id);
    if (!detail) return apiError(404, 'PLAN_NOT_FOUND');
    return NextResponse.json(detail);
  } catch (error) {
    return internalError(error);
  }
}

export async function PATCH(request: Request, { params }: Ctx) {
  try {
    const parsedId = parsePlanId((await params).id);
    if (!parsedId.ok) return parsedId.response;
    const id = parsedId.id;

    const raw = await readJsonBody(request);
    const viewOnly =
      typeof raw === 'object' &&
      raw !== null &&
      Object.keys(raw).length === 1 &&
      'viewState' in raw;
    // Se valida contra la rama concreta para que `field` sea útil.
    const parsed = patchPlanSchema.options[viewOnly ? 0 : 1].safeParse(raw);
    if (!parsed.success) return validationError(parsed.error);
    const body = parsed.data;

    if (viewOnly) {
      // viewState solo: no incrementa revision ni toca updated_at.
      const rows = await sql`
        UPDATE columnar_plans
        SET view_state = ${JSON.stringify(body.viewState)}::jsonb
        WHERE id = ${id}
        RETURNING id, name, start_month_key, month_count, initial_balance,
                  view_state, revision, updated_at
      `;
      if (rows.length === 0) return apiError(404, 'PLAN_NOT_FOUND');
      const plan = mapPlanRow(rows[0]);
      return NextResponse.json({
        plan,
        revision: plan.revision,
        conflict: false,
      });
    }

    const data = body as {
      baseRevision: number;
      name?: string;
      initialBalance?: string;
      viewState?: unknown;
    };
    const name = data.name ?? null;
    const rows = await sql`
      WITH prev AS (
        SELECT revision FROM columnar_plans WHERE id = ${id}
      )
      UPDATE columnar_plans p
      SET name = COALESCE(${name}::text, p.name),
          name_normalized = COALESCE(${name === null ? null : normalizeName(name)}::text, p.name_normalized),
          initial_balance = COALESCE(${data.initialBalance ?? null}::numeric, p.initial_balance),
          view_state = COALESCE(${data.viewState === undefined ? null : JSON.stringify(data.viewState)}::jsonb, p.view_state),
          revision = p.revision + 1,
          updated_at = now()
      FROM prev
      WHERE p.id = ${id}
      RETURNING p.id, p.name, p.start_month_key, p.month_count,
                p.initial_balance, p.view_state, p.revision, p.updated_at,
                prev.revision AS previous_revision
    `;
    if (rows.length === 0) return apiError(404, 'PLAN_NOT_FOUND');
    const plan = mapPlanRow(rows[0]);
    return NextResponse.json({
      plan,
      revision: plan.revision,
      conflict: Number(rows[0].previous_revision) !== data.baseRevision,
    });
  } catch (error) {
    if (isUniqueViolation(error)) return nameTaken();
    return internalError(error);
  }
}

export async function DELETE(_request: Request, { params }: Ctx) {
  try {
    const parsed = parsePlanId((await params).id);
    if (!parsed.ok) return parsed.response;

    // La cascada (subgrupos, filas, celdas) la hace la BD.
    const rows = await sql`
      DELETE FROM columnar_plans WHERE id = ${parsed.id} RETURNING id
    `;
    if (rows.length === 0) return apiError(404, 'PLAN_NOT_FOUND');
    return NextResponse.json({ success: true });
  } catch (error) {
    return internalError(error);
  }
}
