import { NextResponse } from 'next/server';
import {
  apiError,
  fieldIssuesToErrorDetails,
} from '@/lib/business-projections/api-errors';
import {
  deleteScenario,
  getScenario,
  renameScenario,
  updateScenario,
} from '@/lib/business-projections/db';
import { graphemeLength } from '@/lib/business-projections/names';
import {
  errorResponse,
  isUuid,
  notFound,
  parseScenarioBody,
  readJson,
  withBreakdown,
} from '@/lib/business-projections/route-helpers';
import { validationMessage } from '@/lib/business-projections/validate';
import { BUSINESS_PROJECTION_LIMITS } from '@/types/business-projections';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function GET(_request: Request, { params }: RouteContext) {
  const { id } = await params;
  if (!isUuid(id)) {
    return notFound(id);
  }
  try {
    const scenario = await getScenario(id);
    return scenario ? NextResponse.json(withBreakdown(scenario)) : notFound(id);
  } catch (error) {
    return errorResponse(error, 'get');
  }
}

export async function PUT(request: Request, { params }: RouteContext) {
  const { id } = await params;
  const body = await readJson(request);
  if (!body.ok) {
    return body.response;
  }
  const parsed = parseScenarioBody(body.value, true);
  if (!parsed.ok) {
    return parsed.response;
  }
  if (!isUuid(id)) {
    return notFound(id);
  }
  try {
    const outcome = await updateScenario(
      id,
      parsed.expectedRevision as number,
      parsed.input
    );
    if (outcome.kind === 'saved') {
      return NextResponse.json(withBreakdown(outcome.scenario));
    }
    return outcome.kind === 'conflict'
      ? apiError('REVISION_CONFLICT', {
          currentRevision: outcome.currentRevision,
        })
      : notFound(id);
  } catch (error) {
    return errorResponse(error, 'update');
  }
}

export async function PATCH(request: Request, { params }: RouteContext) {
  const { id } = await params;
  const body = await readJson(request);
  if (!body.ok) {
    return body.response;
  }
  const value = body.value as { name?: unknown; expectedRevision?: unknown };
  const fields = [];
  const record = typeof value === 'object' && value !== null ? value : {};
  const rawName = (record as { name?: unknown }).name;
  const expected = (record as { expectedRevision?: unknown }).expectedRevision;
  const name = typeof rawName === 'string' ? rawName.trim() : '';
  const length = graphemeLength(name);
  if (typeof rawName !== 'string' || length === 0) {
    fields.push({
      path: 'name',
      code: 'NAME_REQUIRED',
      message: validationMessage('NAME_REQUIRED'),
    });
  } else if (length > BUSINESS_PROJECTION_LIMITS.SCENARIO_NAME_MAX) {
    fields.push({
      path: 'name',
      code: 'NAME_TOO_LONG',
      message: validationMessage('NAME_TOO_LONG', {
        max: BUSINESS_PROJECTION_LIMITS.SCENARIO_NAME_MAX,
      }),
    });
  }
  if (
    typeof expected !== 'number' ||
    !Number.isInteger(expected) ||
    expected < 0
  ) {
    fields.push({
      path: 'expectedRevision',
      code: 'INVALID_REVISION',
      message: 'Debe ser un entero mayor o igual a 0',
    });
  }
  if (fields.length > 0) {
    return apiError('VALIDATION_ERROR', fieldIssuesToErrorDetails(fields));
  }
  if (!isUuid(id)) {
    return notFound(id);
  }
  try {
    const outcome = await renameScenario(id, expected as number, name);
    if (outcome.kind === 'saved') {
      return NextResponse.json(outcome.renamed);
    }
    return outcome.kind === 'conflict'
      ? apiError('REVISION_CONFLICT', {
          currentRevision: outcome.currentRevision,
        })
      : notFound(id);
  } catch (error) {
    return errorResponse(error, 'rename');
  }
}

export async function DELETE(_request: Request, { params }: RouteContext) {
  const { id } = await params;
  if (!isUuid(id)) {
    return notFound(id);
  }
  try {
    const deletedId = await deleteScenario(id);
    return deletedId ? NextResponse.json({ deletedId }) : notFound(id);
  } catch (error) {
    return errorResponse(error, 'delete');
  }
}
