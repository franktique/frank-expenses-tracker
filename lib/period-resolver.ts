/**
 * Server-side resolution of the period a request works on.
 *
 * The selected period is local to each client instance (browser tab, mobile
 * app instance), sent on every API call as the `X-Period-Id` header. The
 * global `periods.is_open` flag is only the default for clients that have no
 * local selection yet (and for old clients that do not send the header).
 *
 * Resolution order: explicit id (query/body) → X-Period-Id → is_open = true.
 * A header that is malformed or points to a missing period is ignored (falls
 * back to the default) so a stale tab cannot break every request; an explicit
 * id is the caller's responsibility to validate (see resolvePeriodById).
 */

import { sql } from '@/lib/db';

export const PERIOD_HEADER = 'X-Period-Id';

/** A `periods` row (SELECT *). */
export interface PeriodRow {
  id: string;
  name: string;
  month: number;
  year: number;
  is_open: boolean;
  [column: string]: any;
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Period ids are UUIDs; reject anything else before it reaches a ::uuid cast. */
export function isValidPeriodId(id: unknown): id is string {
  return typeof id === 'string' && UUID_RE.test(id.trim());
}

/** Raw X-Period-Id header value, trimmed, or null when absent/empty. */
export function getPeriodIdFromHeaders(
  headers: Pick<Headers, 'get'> | null | undefined
): string | null {
  const value = headers?.get(PERIOD_HEADER)?.trim();
  return value ? value : null;
}

/** Fetch a period row by id, or null when malformed or not found. */
export async function resolvePeriodById(
  id: string | null | undefined
): Promise<PeriodRow | null> {
  if (!isValidPeriodId(id)) return null;
  const [period] = await sql`SELECT * FROM periods WHERE id = ${id.trim()}`;
  return (period as PeriodRow) || null;
}

/** The global default period (is_open = true), or null. */
export async function getDefaultPeriod(): Promise<PeriodRow | null> {
  const [period] = await sql`
    SELECT * FROM periods WHERE is_open = true
    ORDER BY year DESC, month DESC LIMIT 1
  `;
  return (period as PeriodRow) || null;
}

/**
 * Resolve the period a request works on: X-Period-Id when it names an
 * existing period, otherwise the default (is_open = true) period.
 */
export async function resolveRequestPeriod(
  request: { headers: Pick<Headers, 'get'> } | null | undefined
): Promise<PeriodRow | null> {
  const headerId = getPeriodIdFromHeaders(request?.headers);
  if (headerId) {
    const period = await resolvePeriodById(headerId);
    if (period) return period;
    console.warn(
      `${PERIOD_HEADER} "${headerId}" no corresponde a un periodo; usando el periodo por defecto`
    );
  }
  return getDefaultPeriod();
}
