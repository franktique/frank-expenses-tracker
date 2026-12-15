import { NextResponse } from 'next/server';
import { ScenarioInputSchema } from '@/types/business-projections';
import type {
  Breakdown,
  Scenario,
  ScenarioInput,
} from '@/types/business-projections';
import { apiError } from './api-errors';
import type { FieldIssue } from './api-errors';
import { computeBreakdown, scenarioToBreakdownInput } from './calculate';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID.test(value);
}

/** Postgres 42P01: the migration has not been run yet. */
export function isMissingTable(error: unknown): boolean {
  const e = error as { code?: string; message?: string };
  return (
    e?.code === '42P01' ||
    /relation "business_projection_\w*" does not exist/.test(e?.message ?? '')
  );
}

export function errorResponse(error: unknown, context: string): NextResponse {
  if (isMissingTable(error)) {
    return apiError('TABLE_NOT_FOUND');
  }
  console.error(`Error in business projections (${context}):`, error);
  return apiError('INTERNAL_ERROR');
}

export function validationError(fields: FieldIssue[]): NextResponse {
  return apiError('VALIDATION_ERROR', { fields });
}

export function notFound(id: string): NextResponse {
  return apiError('SCENARIO_NOT_FOUND', { id });
}

export type Body =
  | { ok: true; value: unknown }
  | { ok: false; response: NextResponse };

export async function readJson(request: Request): Promise<Body> {
  try {
    return { ok: true, value: await request.json() };
  } catch {
    return {
      ok: false,
      response: validationError([
        {
          path: '',
          code: 'INVALID_JSON',
          message: 'El cuerpo no es JSON válido',
        },
      ]),
    };
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export type ParsedScenarioBody =
  | { ok: true; input: ScenarioInput; expectedRevision: number | null }
  | { ok: false; response: NextResponse };

function trimmed(input: ScenarioInput): ScenarioInput {
  return {
    ...input,
    name: input.name.trim(),
    streams: input.streams.map((stream) => ({
      ...stream,
      name: stream.name.trim(),
    })),
  };
}

/**
 * `breakdown` is derived and ignored if sent. `expectedRevision` is required
 * only when `requireRevision` is set (PUT).
 */
export function parseScenarioBody(
  body: unknown,
  requireRevision: boolean
): ParsedScenarioBody {
  if (!isRecord(body)) {
    return {
      ok: false,
      response: validationError([
        { path: '', code: 'INVALID_TYPE', message: 'Se esperaba un objeto' },
      ]),
    };
  }
  const { breakdown, expectedRevision, ...rest } = body;
  const fields: FieldIssue[] = [];

  let revision: number | null = null;
  if (requireRevision || expectedRevision !== undefined) {
    if (
      typeof expectedRevision !== 'number' ||
      !Number.isInteger(expectedRevision) ||
      expectedRevision < 0
    ) {
      fields.push({
        path: 'expectedRevision',
        code: 'INVALID_REVISION',
        message: 'Debe ser un entero mayor o igual a 0',
      });
    } else {
      revision = expectedRevision;
    }
  }

  const parsed = ScenarioInputSchema.safeParse(rest);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const params = (issue as { params?: { code?: string } }).params;
      fields.push({
        path: issue.path.join('.'),
        code: params?.code ?? 'INVALID_TYPE',
        message: issue.message,
      });
    }
  }
  if (fields.length > 0 || !parsed.success) {
    return { ok: false, response: validationError(fields) };
  }
  return { ok: true, input: trimmed(parsed.data), expectedRevision: revision };
}

export function withBreakdown(scenario: Scenario): Scenario & {
  breakdown: Breakdown;
} {
  return {
    ...scenario,
    breakdown: computeBreakdown(scenarioToBreakdownInput(scenario)),
  };
}
