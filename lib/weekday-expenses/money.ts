import { formatCurrency } from '@/lib/utils';

const NBSP = '\u00a0';
const COMPACT_UNITS = [
  { size: 1, suffix: '' },
  { size: 1_000, suffix: 'k' },
  { size: 1_000_000, suffix: 'M' },
  { size: 1_000_000_000, suffix: 'MM' },
];

/** Integer division, rounding halves towards +∞. `d` must be positive. */
export function divideRoundHalfUp(n: number, d: number): number {
  const two = BigInt(2);
  const numerator = BigInt(n) * two + BigInt(d);
  const denominator = BigInt(d) * two;
  // BigInt division truncates towards zero; negative remainders need floor.
  let quotient = numerator / denominator;
  if (numerator % denominator < BigInt(0)) quotient -= BigInt(1);
  return Number(quotient);
}

export function centsToPesos(c: number): number {
  return divideRoundHalfUp(c, 100);
}

export function averagePesos(c: number, occurrences: number): number | null {
  if (occurrences === 0) return null;
  return divideRoundHalfUp(c, 100 * occurrences);
}

export function formatPesos(pesos: number): string {
  return formatCurrency(pesos);
}

export function formatCompactPesos(pesos: number): string {
  let index = 0;
  while (
    index < COMPACT_UNITS.length - 1 &&
    Math.abs(pesos) >= COMPACT_UNITS[index + 1].size
  ) {
    index++;
  }
  if (index === 0) return String(pesos);

  let tenths = divideRoundHalfUp(pesos, COMPACT_UNITS[index].size / 10);
  // 999 950 rounds to 1 000,0 k, which belongs to the next unit.
  if (Math.abs(tenths) >= 10_000 && index < COMPACT_UNITS.length - 1) {
    index++;
    tenths = divideRoundHalfUp(pesos, COMPACT_UNITS[index].size / 10);
  }

  const absolute = Math.abs(tenths);
  const whole = Math.floor(absolute / 10).toLocaleString('es-CO');
  const decimal = absolute % 10 === 0 ? '' : `,${absolute % 10}`;
  const sign = tenths < 0 ? '-' : '';
  return `${sign}${whole}${decimal}${NBSP}${COMPACT_UNITS[index].suffix}`;
}

/** Requires `total > 0` and `part >= 0`. */
export function formatShare(part: number, total: number): string {
  const percent = divideRoundHalfUp(part * 100, total);
  if (percent === 0 && part > 0) return `<1${NBSP}%`;
  if (percent === 100 && part < total) return `>99${NBSP}%`;
  return `${percent}${NBSP}%`;
}
