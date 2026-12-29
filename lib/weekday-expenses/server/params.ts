import { MAX_PERIODS } from '@/lib/weekday-expenses/api-client';
import { MAX_YEAR, MIN_YEAR } from '@/lib/weekday-expenses/dates';
import { fieldIssue, type FieldIssue } from './api-errors';

export type Parsed<T> =
  | { ok: true; value: T }
  | { ok: false; fields: FieldIssue[] };

/** A `null` filter does not narrow the expenses. */
export interface ItemsQuery {
  periodIds: string[] | null;
  weekday: number | null;
  date: string | null;
  asOf: string | null;
  offset: number;
}

export const PAGE_SIZE = 100;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isYear = (year: number) => year >= MIN_YEAR && year <= MAX_YEAR;

const isMonth = (value: string) =>
  /^\d{4}-(0[1-9]|1[0-2])$/.test(value) && isYear(Number(value.slice(0, 4)));

function isDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  if (!isMonth(value.slice(0, 7))) return false;
  // Impossible days roll over into another date.
  const time = Date.parse(`${value}T00:00:00Z`);
  return (
    !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value
  );
}

/** Reads a mandatory parameter, recording why it cannot be used. */
function read(
  params: URLSearchParams,
  path: string,
  isValid: (value: string) => boolean,
  fields: FieldIssue[]
): string {
  const value = params.get(path) ?? '';
  if (value === '') fields.push(fieldIssue(path, 'REQUIRED'));
  else if (!isValid(value)) fields.push(fieldIssue(path, 'INVALID_FORMAT'));
  return value;
}

function reject(
  params: URLSearchParams,
  paths: string[],
  fields: FieldIssue[]
): void {
  for (const path of paths) {
    if (params.has(path)) fields.push(fieldIssue(path, 'NOT_ALLOWED'));
  }
}

function readPeriodIds(
  params: URLSearchParams,
  fields: FieldIssue[]
): string[] {
  const value = read(
    params,
    'periodIds',
    (list) => list.split(',').every((id) => UUID.test(id)),
    fields
  );
  const ids = Array.from(new Set(value.toLowerCase().split(',')));
  if (ids.length > MAX_PERIODS) {
    fields.push(fieldIssue('periodIds', 'TOO_MANY'));
  }
  return ids;
}

const result = <T>(value: T, fields: FieldIssue[]): Parsed<T> =>
  fields.length > 0 ? { ok: false, fields } : { ok: true, value };

export function parseSummaryParams(
  params: URLSearchParams
): Parsed<{ periodIds: string[] }> {
  const fields: FieldIssue[] = [];
  const periodIds = readPeriodIds(params, fields);
  return result({ periodIds }, fields);
}

export function parseCalendarParams(
  params: URLSearchParams
): Parsed<{ month: string }> {
  const fields: FieldIssue[] = [];
  const month = read(params, 'month', isMonth, fields);
  return result({ month }, fields);
}

export function parseItemsParams(params: URLSearchParams): Parsed<ItemsQuery> {
  const fields: FieldIssue[] = [];
  const scope = read(
    params,
    'scope',
    (value) => value === 'weekday' || value === 'date',
    fields
  );
  // Which other parameters apply depends on the scope.
  if (fields.length > 0) return { ok: false, fields };

  const query: ItemsQuery = {
    periodIds: null,
    weekday: null,
    date: null,
    asOf: null,
    offset: 0,
  };

  if (scope === 'weekday') {
    query.periodIds = readPeriodIds(params, fields);
    query.weekday = Number(
      read(params, 'weekday', (value) => /^[1-7]$/.test(value), fields)
    );
    const measure = read(
      params,
      'measure',
      (value) => value === 'total' || value === 'average',
      fields
    );
    if (measure === 'total') {
      reject(params, ['asOf'], fields);
    } else if (measure === 'average' || params.has('asOf')) {
      query.asOf = read(params, 'asOf', isDate, fields);
    }
    reject(params, ['date'], fields);
  } else {
    reject(params, ['periodIds', 'weekday', 'measure', 'asOf'], fields);
    query.date = read(params, 'date', isDate, fields);
  }

  const offset = params.get('offset');
  if (offset !== null) {
    query.offset = Number(offset);
    if (
      !/^\d+$/.test(offset) ||
      !Number.isSafeInteger(query.offset) ||
      query.offset % PAGE_SIZE !== 0
    ) {
      fields.push(fieldIssue('offset', 'INVALID_FORMAT'));
    }
  }

  return result(query, fields);
}
