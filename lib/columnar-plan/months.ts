import type { MonthKey } from '@/types/columnar-plan';

// Único módulo con conversión de meses (R1): monthKey = year * 12 + month0,
// con month0 0–11 (enero = 0), igual que `periods.month`.

const MONTH_ABBR = [
  'ene',
  'feb',
  'mar',
  'abr',
  'may',
  'jun',
  'jul',
  'ago',
  'sep',
  'oct',
  'nov',
  'dic',
] as const;

export function toMonthKey(year: number, month0: number): MonthKey {
  return year * 12 + month0;
}

export function fromMonthKey(key: MonthKey): { year: number; month0: number } {
  const month0 = ((key % 12) + 12) % 12;
  return { year: (key - month0) / 12, month0 };
}

export function periodToMonthKey(period: {
  year: number;
  month: number;
}): MonthKey {
  return toMonthKey(period.year, period.month);
}

export function formatMonthLabel(key: MonthKey): string {
  const { year, month0 } = fromMonthKey(key);
  return `${MONTH_ABBR[month0]} ${year}`;
}

export function monthKeyToIso(key: MonthKey): string {
  const { year, month0 } = fromMonthKey(key);
  return `${year}-${String(month0 + 1).padStart(2, '0')}`;
}

export function monthRange(start: MonthKey, count: number): MonthKey[] {
  return Array.from({ length: Math.max(0, count) }, (_, i) => start + i);
}
