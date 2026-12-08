import { sql } from '@/lib/db';
import {
  apiError,
  internalError,
  isUniqueViolation,
  readJsonBody,
  validationError,
} from '@/lib/columnar-plan/api-errors';
import { mapPlanRow } from '@/lib/columnar-plan/db';
import { normalizeName } from '@/lib/columnar-plan/names';
import { createPlanSchema } from '@/types/columnar-plan';
import { NextResponse } from 'next/server';

type DbRow = Record<string, any>;

const DEFAULT_INCOME_ROW = 'Ingreso principal';
const DEFAULT_SAVING_ROW = 'Ahorro';

export async function GET() {
  try {
    const rows = (await sql`
      SELECT id, name, start_month_key, month_count, updated_at
      FROM columnar_plans
      ORDER BY updated_at DESC
    `) as DbRow[];
    const plans = rows.map((r) => ({
      id: r.id,
      name: r.name,
      startMonthKey: Number(r.start_month_key),
      monthCount: Number(r.month_count),
      updatedAt:
        r.updated_at instanceof Date
          ? r.updated_at.toISOString()
          : String(r.updated_at),
    }));
    return NextResponse.json({ plans });
  } catch (error) {
    return internalError(error);
  }
}

interface PlannedSubgroup {
  id: string;
  name: string;
  displayOrder: number;
}

/** R16: subgrupos de una simulación y la asignación categoría → subgrupo. */
async function loadSimulationStructure(simulationId: number) {
  const sims = (await sql`
    SELECT id FROM simulations WHERE id = ${simulationId}
  `) as DbRow[];
  if (sims.length === 0) return null;

  const rows = (await sql`
    SELECT sg.id, sg.name, sg.display_order, sc.category_id
    FROM simulation_subgroups sg
    LEFT JOIN subgroup_categories sc ON sc.subgroup_id = sg.id
    WHERE sg.simulation_id = ${simulationId}
    ORDER BY sg.display_order, sg.name, sc.order_within_subgroup
  `) as DbRow[];

  const subgroups: PlannedSubgroup[] = [];
  const seenNames = new Set<string>();
  const planSubgroupBySim = new Map<string, string>();
  const subgroupByCategory = new Map<string, string>();
  for (const r of rows) {
    const simId = String(r.id);
    if (!planSubgroupBySim.has(simId)) {
      const name = String(r.name).trim().slice(0, 60).trim();
      const key = normalizeName(name);
      // El nombre del subgrupo debe ser único dentro del plan.
      if (name === '' || seenNames.has(key)) continue;
      seenNames.add(key);
      const id = crypto.randomUUID();
      planSubgroupBySim.set(simId, id);
      subgroups.push({ id, name, displayOrder: subgroups.length });
    }
    const planId = planSubgroupBySim.get(simId);
    if (planId && r.category_id && !subgroupByCategory.has(r.category_id)) {
      subgroupByCategory.set(String(r.category_id), planId);
    }
  }
  return { subgroups, subgroupByCategory };
}

export async function POST(request: Request) {
  try {
    const raw = await readJsonBody(request);
    const parsed = createPlanSchema.safeParse(raw);
    if (!parsed.success) return validationError(parsed.error);
    const input = parsed.data;

    const copyFrom = input.copyStructureFromSimulationId;
    const warnings: string[] = [];
    let structure: Awaited<ReturnType<typeof loadSimulationStructure>> = null;
    if (copyFrom !== undefined) {
      structure = await loadSimulationStructure(copyFrom);
      if (!structure) return apiError(404, 'SOURCE_NOT_FOUND');
      if (!input.localStructure) warnings.push('LOCAL_STRUCTURE_MISSING');
    }
    const local = copyFrom !== undefined ? input.localStructure : null;

    const categories = (await sql`
      SELECT id, name FROM categories
    `) as DbRow[];
    const excluded = new Set(local?.excludedCategoryIds ?? []);
    const alphabetical = categories
      .filter((c) => !excluded.has(c.id))
      .sort(
        (a, b) =>
          String(a.name).localeCompare(String(b.name), 'es', {
            sensitivity: 'base',
          }) || String(a.id).localeCompare(String(b.id))
      );
    const rank = new Map(
      (local?.categoryOrder ?? []).map((id, i) => [id, i] as const)
    );
    // Las categorías fuera de `categoryOrder` van al final, en orden alfabético.
    const expense = local?.categoryOrder
      ? [
          ...alphabetical
            .filter((c) => rank.has(c.id))
            .sort((a, b) => rank.get(a.id)! - rank.get(b.id)!),
          ...alphabetical.filter((c) => !rank.has(c.id)),
        ]
      : alphabetical;

    const rowIds: string[] = [];
    const rowSections: string[] = [];
    const rowNames: string[] = [];
    const rowNormalized: string[] = [];
    const rowCategories: string[] = []; // '' = NULL
    const rowSubgroups: string[] = []; // '' = NULL
    const rowOrders: number[] = [];
    const pushRow = (
      section: string,
      name: string,
      order: number,
      categoryId = '',
      subgroupId = ''
    ) => {
      rowIds.push(crypto.randomUUID());
      rowSections.push(section);
      rowNames.push(name);
      rowNormalized.push(normalizeName(name));
      rowCategories.push(categoryId);
      rowSubgroups.push(subgroupId);
      rowOrders.push(order);
    };
    pushRow('income', DEFAULT_INCOME_ROW, 0);
    expense.forEach((c, i) =>
      pushRow(
        'expense',
        String(c.name),
        i,
        String(c.id),
        structure?.subgroupByCategory.get(String(c.id)) ?? ''
      )
    );
    pushRow('saving', DEFAULT_SAVING_ROW, 0);

    const subgroups = structure?.subgroups ?? [];
    const planId = crypto.randomUUID();
    const name = input.name;

    // Una sola sentencia con CTEs: o se crea todo o nada (R2).
    const rows = (await sql`
      WITH new_plan AS (
        INSERT INTO columnar_plans (
          id, name, name_normalized, start_month_key, month_count,
          initial_balance
        )
        VALUES (
          ${planId}::uuid, ${name}, ${normalizeName(name)},
          ${input.startMonthKey}::int, ${input.monthCount}::int,
          ${input.initialBalance ?? '0'}::numeric
        )
        ON CONFLICT (name_normalized) DO NOTHING
        RETURNING id, name, start_month_key, month_count, initial_balance,
                  view_state, revision, updated_at
      ),
      new_subgroups AS (
        INSERT INTO columnar_plan_subgroups (
          id, plan_id, name, name_normalized, display_order
        )
        SELECT s.id, np.id, s.name, s.name_normalized, s.display_order
        FROM new_plan np,
          unnest(
            ${subgroups.map((s) => s.id)}::uuid[],
            ${subgroups.map((s) => s.name)}::text[],
            ${subgroups.map((s) => normalizeName(s.name))}::text[],
            ${subgroups.map((s) => s.displayOrder)}::int[]
          ) AS s(id, name, name_normalized, display_order)
        RETURNING id
      ),
      new_rows AS (
        INSERT INTO columnar_plan_rows (
          id, plan_id, section, name, name_normalized, category_id,
          subgroup_id, display_order
        )
        SELECT r.id, np.id, r.section, r.name, r.name_normalized,
               NULLIF(r.category_id, '')::uuid,
               NULLIF(r.subgroup_id, '')::uuid, r.display_order
        FROM new_plan np,
          unnest(
            ${rowIds}::uuid[],
            ${rowSections}::text[],
            ${rowNames}::text[],
            ${rowNormalized}::text[],
            ${rowCategories}::text[],
            ${rowSubgroups}::text[],
            ${rowOrders}::int[]
          ) AS r(id, section, name, name_normalized, category_id,
                 subgroup_id, display_order)
        RETURNING id
      )
      SELECT * FROM new_plan
    `) as DbRow[];

    if (rows.length === 0) {
      return apiError(
        409,
        'NAME_TAKEN',
        'Ya existe un plan con ese nombre',
        'name'
      );
    }
    return NextResponse.json(
      { plan: mapPlanRow(rows[0]), warnings },
      { status: 201 }
    );
  } catch (error) {
    if (isUniqueViolation(error)) {
      return apiError(
        409,
        'NAME_TAKEN',
        'Ya existe un plan con ese nombre',
        'name'
      );
    }
    return internalError(error);
  }
}
