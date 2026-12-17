import { NextResponse } from 'next/server';
import { apiError } from '@/lib/business-projections/api-errors';
import type { FieldIssue } from '@/lib/business-projections/api-errors';
import { compareScenarios } from '@/lib/business-projections/compare';
import { getScenariosByIds } from '@/lib/business-projections/db';
import {
  errorResponse,
  isUuid,
  validationError,
} from '@/lib/business-projections/route-helpers';
import { BUSINESS_PROJECTION_LIMITS } from '@/types/business-projections';

const { COMPARE_MIN, COMPARE_MAX } = BUSINESS_PROJECTION_LIMITS;

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const rawIds = params.get('ids') ?? '';
  const ids =
    rawIds === '' ? [] : rawIds.split(',').map((id) => id.trim().toLowerCase());
  const fields: FieldIssue[] = [];

  if (ids.length < COMPARE_MIN || ids.length > COMPARE_MAX) {
    fields.push({
      path: 'ids',
      code: 'RANGE',
      message: `Elige entre ${COMPARE_MIN} y ${COMPARE_MAX} escenarios`,
    });
  } else if (ids.some((id) => !isUuid(id))) {
    fields.push({
      path: 'ids',
      code: 'INVALID_UUID',
      message: 'Hay identificadores que no son válidos',
    });
  } else if (new Set(ids).size !== ids.length) {
    fields.push({
      path: 'ids',
      code: 'DUPLICATE',
      message: 'No repitas escenarios',
    });
  }

  const ref = (params.get('ref') ?? ids[0] ?? '').toLowerCase();
  if (fields.length === 0 && !ids.includes(ref)) {
    fields.push({
      path: 'ref',
      code: 'NOT_IN_IDS',
      message: 'La referencia debe ser uno de los escenarios elegidos',
    });
  }
  if (fields.length > 0) {
    return validationError(fields);
  }

  try {
    const found = await getScenariosByIds(ids);
    const byId = new Map(found.map((scenario) => [scenario.id, scenario]));
    const missingIds = ids.filter((id) => !byId.has(id));
    if (missingIds.length > 0) {
      return apiError('SCENARIO_NOT_FOUND', { missingIds });
    }
    const ordered = ids.map((id) => byId.get(id)!);
    return NextResponse.json(compareScenarios(ordered, ref));
  } catch (error) {
    return errorResponse(error, 'compare');
  }
}
