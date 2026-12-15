import { NextResponse } from 'next/server';
import { insertScenario, listScenarios } from '@/lib/business-projections/db';
import {
  errorResponse,
  parseScenarioBody,
  readJson,
  withBreakdown,
} from '@/lib/business-projections/route-helpers';

export async function GET() {
  try {
    return NextResponse.json({ scenarios: await listScenarios() });
  } catch (error) {
    return errorResponse(error, 'list');
  }
}

export async function POST(request: Request) {
  const body = await readJson(request);
  if (!body.ok) {
    return body.response;
  }
  const parsed = parseScenarioBody(body.value, false);
  if (!parsed.ok) {
    return parsed.response;
  }
  try {
    const scenario = await insertScenario(parsed.input);
    return NextResponse.json(withBreakdown(scenario), { status: 201 });
  } catch (error) {
    return errorResponse(error, 'create');
  }
}
