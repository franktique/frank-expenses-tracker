import { BUSINESS_PROJECTION_LIMITS } from '@/types/business-projections';
import type { ValidationCode } from '@/types/business-projections';

export type ParseResult =
  | { ok: true; value: number }
  | { ok: false; code: ValidationCode };

const TARGET_PLAIN = /^\d+$/;
const TARGET_GROUPED = /^\d{1,3}(\.\d{3})+$/;
const DECIMAL = /^(\d+)(?:[.,](\d+))?$/;

/**
 * Whole pesos. Only `10000000` and `10.000.000` (optionally with `$` and
 * spaces) are accepted; anything else is an error, never reinterpreted
 * (`1.5` is not 1500, `10,000,000` is not 10 million).
 */
export function parseTarget(text: string): ParseResult {
  const cleaned = text.replace(/[$\s]/g, '');
  if (cleaned === '') {
    return { ok: false, code: 'TARGET_REQUIRED' };
  }
  if (!TARGET_PLAIN.test(cleaned) && !TARGET_GROUPED.test(cleaned)) {
    return { ok: false, code: 'TARGET_FORMAT' };
  }
  const value = Number(cleaned.replace(/\./g, ''));
  if (value < 1 || value > BUSINESS_PROJECTION_LIMITS.TARGET_MAX) {
    return { ok: false, code: 'TARGET_RANGE' };
  }
  return { ok: true, value };
}

/**
 * One optional `,` or `.` as decimal mark, no thousands separator. Returns
 * hundredths (`4,33` → 433). A third decimal is an error, never rounded.
 */
export function parseDecimal(text: string): ParseResult {
  const match = DECIMAL.exec(text.trim());
  if (!match) {
    return { ok: false, code: 'DECIMAL_FORMAT' };
  }
  const fraction = match[2] ?? '';
  if (fraction.length > 2) {
    return { ok: false, code: 'TOO_MANY_DECIMALS' };
  }
  const value = Number(match[1]) * 100 + Number(fraction.padEnd(2, '0'));
  return { ok: true, value };
}

/**
 * Server side: a JSON number goes through `String(value)` and the same
 * parser. `x * 100` is never used (`0.29 * 100` is 28.999999999999996).
 * Exponent notation, NaN, Infinity and negatives fail the pattern; `-0`
 * stringifies to "0".
 */
export function toHundredths(value: number): ParseResult {
  return parseDecimal(String(value));
}

function groupThousands(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

export function formatPesos(value: number): string {
  const rounded = Math.round(Math.abs(value));
  const body = `$ ${groupThousands(String(rounded))}`;
  return value < 0 && rounded !== 0 ? `-${body}` : body;
}

/** Input in hundredths: 433 → "4,33", 550 → "5,5", 5000 → "50". */
export function formatDecimal(hundredths: number): string {
  const sign = hundredths < 0 ? '-' : '';
  const absolute = Math.abs(Math.round(hundredths));
  const whole = Math.floor(absolute / 100);
  const fraction = String(absolute % 100)
    .padStart(2, '0')
    .replace(/0+$/, '');
  const grouped = groupThousands(String(whole));
  return `${sign}${grouped}${fraction ? `,${fraction}` : ''}`;
}

/** On blur: reformat only when the text is valid, otherwise keep it. */
export function reformatTarget(text: string): string {
  const parsed = parseTarget(text);
  return parsed.ok ? formatPesos(parsed.value) : text;
}

export function reformatDecimal(text: string): string {
  const parsed = parseDecimal(text);
  return parsed.ok ? formatDecimal(parsed.value) : text;
}
