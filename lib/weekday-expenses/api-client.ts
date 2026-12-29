import type { DetailRequest } from '@/types/weekday-expenses';

const BASE_URL = '/api/dashboard/weekday-expenses';

/** Most periods one query accepts; more would not fit in the address. */
export const MAX_PERIODS = 240;

// Ids, months and dates need no escaping.
export function summaryUrl(periodIds: string[]): string {
  return `${BASE_URL}/summary?periodIds=${periodIds.join(',')}`;
}

export function calendarUrl(month: string): string {
  return `${BASE_URL}/calendar?month=${month}`;
}

export function itemsUrl(request: DetailRequest, offset: number): string {
  const params = [`scope=${request.scope}`];
  if (request.scope === 'date') {
    params.push(`date=${request.date}`);
  } else {
    params.push(
      `periodIds=${request.periodIds.join(',')}`,
      `weekday=${request.weekday}`,
      `measure=${request.measure}`
    );
    if (request.measure === 'average') params.push(`asOf=${request.asOf}`);
  }
  params.push(`offset=${offset}`);
  return `${BASE_URL}/items?${params.join('&')}`;
}
