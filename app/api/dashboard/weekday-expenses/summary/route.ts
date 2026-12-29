import { NextRequest, NextResponse } from 'next/server';
import { colombiaToday } from '@/lib/weekday-expenses/dates';
import {
  internalError,
  validationError,
} from '@/lib/weekday-expenses/server/api-errors';
import { buildSummary } from '@/lib/weekday-expenses/server/build-summary';
import { parseSummaryParams } from '@/lib/weekday-expenses/server/params';
import {
  fetchSelectedPeriods,
  fetchSummaryGroups,
} from '@/lib/weekday-expenses/server/queries';

export async function GET(request: NextRequest) {
  const parsed = parseSummaryParams(request.nextUrl.searchParams);
  if (!parsed.ok) return validationError(parsed.fields);

  try {
    const { periodIds, excludedCategoryIds } = parsed.value;
    const [periods, groups] = await Promise.all([
      fetchSelectedPeriods(periodIds),
      fetchSummaryGroups(periodIds, excludedCategoryIds),
    ]);
    const today = colombiaToday(new Date());
    return NextResponse.json(buildSummary({ periods, groups, today }));
  } catch (error) {
    return internalError(error);
  }
}
