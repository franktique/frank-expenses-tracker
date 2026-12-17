import { NextResponse } from 'next/server';
import { duplicateScenario } from '@/lib/business-projections/db';
import {
  errorResponse,
  isUuid,
  notFound,
  withBreakdown,
} from '@/lib/business-projections/route-helpers';

interface RouteContext {
  params: Promise<{ id: string }>;
}

export async function POST(_request: Request, { params }: RouteContext) {
  const { id } = await params;
  if (!isUuid(id)) {
    return notFound(id);
  }
  try {
    const copy = await duplicateScenario(id);
    return copy
      ? NextResponse.json(withBreakdown(copy), { status: 201 })
      : notFound(id);
  } catch (error) {
    return errorResponse(error, 'duplicate');
  }
}
