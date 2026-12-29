import { NextRequest, NextResponse } from 'next/server';
import {
  internalError,
  validationError,
} from '@/lib/weekday-expenses/server/api-errors';
import { buildCalendar } from '@/lib/weekday-expenses/server/build-calendar';
import { parseCalendarParams } from '@/lib/weekday-expenses/server/params';
import { fetchCalendarGroups } from '@/lib/weekday-expenses/server/queries';

export async function GET(request: NextRequest) {
  const parsed = parseCalendarParams(request.nextUrl.searchParams);
  if (!parsed.ok) return validationError(parsed.fields);

  try {
    const { month, excludedCategoryIds } = parsed.value;
    const groups = await fetchCalendarGroups(month, excludedCategoryIds);
    return NextResponse.json(buildCalendar(month, groups));
  } catch (error) {
    return internalError(error);
  }
}
