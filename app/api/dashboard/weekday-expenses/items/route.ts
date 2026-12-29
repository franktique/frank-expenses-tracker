import { NextRequest, NextResponse } from 'next/server';
import {
  internalError,
  validationError,
} from '@/lib/weekday-expenses/server/api-errors';
import {
  PAGE_SIZE,
  parseItemsParams,
} from '@/lib/weekday-expenses/server/params';
import { fetchItemsPage } from '@/lib/weekday-expenses/server/queries';
import type { ItemsResponse } from '@/types/weekday-expenses';

export async function GET(request: NextRequest) {
  const parsed = parseItemsParams(request.nextUrl.searchParams);
  if (!parsed.ok) return validationError(parsed.fields);

  try {
    const page = await fetchItemsPage(parsed.value);
    const next = parsed.value.offset + PAGE_SIZE;
    const response: ItemsResponse = {
      ...page,
      nextOffset: next < page.count ? next : null,
    };
    return NextResponse.json(response);
  } catch (error) {
    return internalError(error);
  }
}
