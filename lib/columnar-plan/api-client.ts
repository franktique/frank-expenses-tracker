import type { z } from 'zod';
import type {
  ColumnarCell,
  ColumnarPlan,
  ColumnarPlanDetail,
  ColumnarPlanSummary,
  ColumnarRow,
  ColumnarSubgroup,
  ColumnarViewState,
  PlanSection,
  createPlanSchema,
  putCellsSchema,
} from '@/types/columnar-plan';
import type { ColumnarErrorCode } from './api-errors';
import type { ActualsResponse } from './compare';
import type { PreloadSourceResponse } from './preload-mapping';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: ColumnarErrorCode | 'NETWORK' | 'UNKNOWN',
    readonly field?: string
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: { 'Content-Type': 'application/json', ...init?.headers },
    });
  } catch {
    throw new ApiError('No se pudo conectar con el servidor', 0, 'NETWORK');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    throw new ApiError(
      data?.error ?? 'Error inesperado',
      res.status,
      data?.code ?? 'UNKNOWN',
      data?.field
    );
  }
  return data as T;
}

const BASE = '/api/columnar-plans';
const planUrl = (id: string) => `${BASE}/${encodeURIComponent(id)}`;
const json = (method: string, body: unknown): RequestInit => ({
  method,
  body: JSON.stringify(body),
});

export type CreatePlanBody = z.input<typeof createPlanSchema>;
export type PutCellsBody = z.input<typeof putCellsSchema>;

/** Resultado de una acción estructural; `field` apunta al campo con error. */
export type ActionResult =
  | { ok: true }
  | { ok: false; message: string; field?: string };

export interface WriteResult {
  revision: number;
  conflict: boolean;
}

export type PatchPlanBody =
  | { viewState: ColumnarViewState }
  | {
      baseRevision: number;
      name?: string;
      initialBalance?: string;
      viewState?: ColumnarViewState;
    };

export type MonthsOpBody =
  | { baseRevision: number; op: 'append' | 'prepend' | 'appendYear' }
  | { baseRevision: number; op: 'duplicateToNext'; sourceMonthKey: number };

export interface SimulationSummary {
  id: number;
  name: string;
  description?: string | null;
  created_at?: string;
  budget_count?: number | string;
}

export async function fetchPlans(): Promise<ColumnarPlanSummary[]> {
  return (await request<{ plans: ColumnarPlanSummary[] }>(BASE)).plans;
}

export function fetchPlan(id: string): Promise<ColumnarPlanDetail> {
  return request(planUrl(id));
}

export function createPlan(
  body: CreatePlanBody
): Promise<{ plan: ColumnarPlan; warnings: string[] }> {
  return request(BASE, json('POST', body));
}

export function patchPlan(
  id: string,
  body: PatchPlanBody
): Promise<WriteResult & { plan: ColumnarPlan }> {
  return request(planUrl(id), json('PATCH', body));
}

export function deletePlan(id: string): Promise<{ success: true }> {
  return request(planUrl(id), { method: 'DELETE' });
}

export async function renamePlan(id: string, name: string): Promise<void> {
  // El resumen de la lista no trae `revision`; se lee la vigente antes de renombrar.
  const { plan } = await fetchPlan(id);
  await patchPlan(id, { baseRevision: plan.revision, name });
}

/** `name` omitido → el servidor propone "<nombre> (copia)". */
export function duplicatePlan(
  id: string,
  name?: string
): Promise<{ plan: ColumnarPlan }> {
  return request(
    `${planUrl(id)}/duplicate`,
    json('POST', name === undefined ? {} : { name })
  );
}

export function postMonths(
  id: string,
  body: MonthsOpBody
): Promise<WriteResult & { plan: ColumnarPlan; cells?: ColumnarCell[] }> {
  return request(`${planUrl(id)}/months`, json('POST', body));
}

export function deleteMonth(
  id: string,
  position: 'first' | 'last',
  baseRevision: number
): Promise<WriteResult & { plan: ColumnarPlan }> {
  const qs = new URLSearchParams({
    position,
    baseRevision: String(baseRevision),
  });
  return request(`${planUrl(id)}/months?${qs}`, { method: 'DELETE' });
}

export function putCells(
  id: string,
  body: PutCellsBody
): Promise<WriteResult & { applied: number; skipped: number }> {
  return request(`${planUrl(id)}/cells`, json('PUT', body));
}

export type AddRowBody =
  | { baseRevision: number; section: 'income' | 'saving'; name: string }
  | {
      baseRevision: number;
      section: 'expense';
      categoryId: string;
      subgroupId?: string | null;
    };

export interface PatchRowBody {
  baseRevision: number;
  name?: string;
  isHidden?: boolean;
  initialBalance?: string;
  subgroupId?: string | null;
}

export interface ReorderItem {
  rowId: string;
  displayOrder: number;
  subgroupId: string | null;
}

export interface CategoryOption {
  id: string;
  name: string;
}

const rowUrl = (id: string, rowId: string) =>
  `${planUrl(id)}/rows/${encodeURIComponent(rowId)}`;
const subgroupUrl = (id: string, subgroupId: string) =>
  `${planUrl(id)}/subgroups/${encodeURIComponent(subgroupId)}`;
const revisionQuery = (baseRevision: number) =>
  `?${new URLSearchParams({ baseRevision: String(baseRevision) })}`;

export function addRow(
  id: string,
  body: AddRowBody
): Promise<WriteResult & { row: ColumnarRow }> {
  return request(`${planUrl(id)}/rows`, json('POST', body));
}

export function patchRow(
  id: string,
  rowId: string,
  body: PatchRowBody
): Promise<WriteResult & { row: ColumnarRow }> {
  return request(rowUrl(id, rowId), json('PATCH', body));
}

export function deleteRow(
  id: string,
  rowId: string,
  baseRevision: number
): Promise<WriteResult> {
  return request(`${rowUrl(id, rowId)}${revisionQuery(baseRevision)}`, {
    method: 'DELETE',
  });
}

export function reorderRows(
  id: string,
  baseRevision: number,
  items: ReorderItem[]
): Promise<WriteResult> {
  return request(
    `${planUrl(id)}/rows/order`,
    json('PUT', { baseRevision, items })
  );
}

export function addSubgroup(
  id: string,
  baseRevision: number,
  name: string
): Promise<WriteResult & { subgroup: ColumnarSubgroup }> {
  return request(
    `${planUrl(id)}/subgroups`,
    json('POST', { baseRevision, name })
  );
}

export function patchSubgroup(
  id: string,
  subgroupId: string,
  body: { baseRevision: number; name?: string; displayOrder?: number }
): Promise<WriteResult & { subgroup: ColumnarSubgroup }> {
  return request(subgroupUrl(id, subgroupId), json('PATCH', body));
}

export function deleteSubgroup(
  id: string,
  subgroupId: string,
  baseRevision: number
): Promise<WriteResult> {
  return request(
    `${subgroupUrl(id, subgroupId)}${revisionQuery(baseRevision)}`,
    { method: 'DELETE' }
  );
}

/**
 * Categorías para "Agregar categoría": usa el endpoint existente
 * `GET /api/categories` (R14: toda categoría existente cuenta como activa).
 */
export async function fetchCategoryOptions(): Promise<CategoryOption[]> {
  const list = await request<{ id: string; name: string }[]>('/api/categories');
  return list.map((c) => ({ id: String(c.id), name: c.name }));
}

/** Categorías que aún no tienen fila en el plan. */
export function availableCategories(
  all: CategoryOption[],
  rows: ColumnarRow[]
): CategoryOption[] {
  const used = new Set(
    rows.flatMap((r) => (r.categoryId ? [r.categoryId] : []))
  );
  return all.filter((c) => !used.has(c.id));
}

/** Reutiliza el endpoint existente `GET /api/simulations` (lo usa T038). */
export function fetchSimulations(): Promise<SimulationSummary[]> {
  return request('/api/simulations');
}

export interface PeriodOption {
  id: string;
  name: string;
  /** 0–11, como en la tabla `periods`; convertir con `periodToMonthKey`. */
  month: number;
  year: number;
}

/** Reutiliza el endpoint existente `GET /api/periods`. */
export async function fetchPeriods(): Promise<PeriodOption[]> {
  const list =
    await request<{ id: string; name: string; month: number; year: number }[]>(
      '/api/periods'
    );
  return list.map((p) => ({
    id: String(p.id),
    name: p.name,
    month: Number(p.month),
    year: Number(p.year),
  }));
}

export type PreloadSourceType = 'simulation' | 'period' | 'period_actuals';

export type PreloadSourceResult = PreloadSourceResponse & {
  source: { type: PreloadSourceType; id: string; name: string };
  warnings: string[];
};

export function fetchPreloadSource(
  id: string,
  type: PreloadSourceType,
  sourceId: string
): Promise<PreloadSourceResult> {
  const qs = new URLSearchParams({ type, sourceId });
  return request(`${planUrl(id)}/preload-source?${qs}`);
}

export function fetchActuals(id: string): Promise<ActualsResponse> {
  return request(`${planUrl(id)}/actuals`);
}

export type { PlanSection };
