import { NextResponse } from 'next/server';

export type ColumnarErrorCode =
  | 'VALIDATION'
  | 'PLAN_NOT_FOUND'
  | 'ROW_NOT_FOUND'
  | 'SUBGROUP_NOT_FOUND'
  | 'SOURCE_NOT_FOUND'
  | 'NAME_TAKEN'
  | 'MONTH_LIMIT'
  | 'LAST_MONTH'
  | 'CATEGORY_ALREADY_IN_PLAN'
  | 'INTERNAL';

export interface ColumnarErrorBody {
  error: string;
  code: ColumnarErrorCode;
  field?: string;
}

export const DEFAULT_MESSAGES: Record<ColumnarErrorCode, string> = {
  VALIDATION: 'Los datos enviados no son válidos',
  PLAN_NOT_FOUND: 'Plan no encontrado',
  ROW_NOT_FOUND: 'Fila no encontrada',
  SUBGROUP_NOT_FOUND: 'Subgrupo no encontrado',
  SOURCE_NOT_FOUND: 'Fuente de precarga no encontrada',
  NAME_TAKEN: 'Ya existe un elemento con ese nombre',
  MONTH_LIMIT: 'Un plan no puede tener más de 120 meses',
  LAST_MONTH: 'No se puede eliminar el único mes del plan',
  CATEGORY_ALREADY_IN_PLAN: 'Esa categoría ya está en el plan',
  INTERNAL: 'Error interno del servidor',
};

export function apiError(
  status: number,
  code: ColumnarErrorCode,
  message?: string,
  field?: string
): NextResponse<ColumnarErrorBody> {
  const body: ColumnarErrorBody = {
    error: message ?? DEFAULT_MESSAGES[code],
    code,
  };
  if (field) body.field = field;
  return NextResponse.json(body, { status });
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value);
}

export type ParsedPlanId =
  | { ok: true; id: string }
  | { ok: false; response: NextResponse<ColumnarErrorBody> };

/** Un id con formato inválido responde 404 PLAN_NOT_FOUND. */
export function parsePlanId(id: string): ParsedPlanId {
  if (!isUuid(id)) {
    return { ok: false, response: apiError(404, 'PLAN_NOT_FOUND') };
  }
  return { ok: true, id };
}

/** Respuesta 400 VALIDATION con `field` = ruta del primer error de Zod. */
export function validationError(error: {
  issues: { path: PropertyKey[]; message: string }[];
}): NextResponse<ColumnarErrorBody> {
  const issue = error.issues[0];
  const field = issue?.path.length
    ? issue.path.map(String).join('.')
    : undefined;
  return apiError(400, 'VALIDATION', issue?.message, field);
}

/** Lee el body JSON; `undefined` si no es JSON válido. */
export async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return undefined;
  }
}

/** Violación de unicidad de Postgres (SQLSTATE 23505). */
export function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === '23505'
  );
}

export function internalError(error: unknown): NextResponse<ColumnarErrorBody> {
  console.error('[columnar-plans]', error);
  return apiError(500, 'INTERNAL');
}
