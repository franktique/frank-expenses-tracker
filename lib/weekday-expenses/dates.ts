import type { PeriodRef, Weekday } from '@/types/weekday-expenses';

/** Years a month or a date can be queried for. */
export const MIN_YEAR = 2000;
export const MAX_YEAR = 9998;
export const FIRST_MONTH = `${MIN_YEAR}-01`;
export const LAST_MONTH = `${MAX_YEAR}-12`;

/** The nearest month that can be queried. */
export function clampMonth(month: string): string {
  // By number: a year of five digits would not sort as text.
  const year = Number(month.slice(0, month.indexOf('-')));
  if (year < MIN_YEAR) return FIRST_MONTH;
  return year > MAX_YEAR ? LAST_MONTH : month;
}

const MONTH_NAMES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

export const WEEKDAY_NAMES: Record<Weekday, string> = {
  1: 'lunes',
  2: 'martes',
  3: 'miércoles',
  4: 'jueves',
  5: 'viernes',
  6: 'sábado',
  7: 'domingo',
};

export const WEEKDAY_PLURALS: Record<Weekday, string> = {
  ...WEEKDAY_NAMES,
  6: 'sábados',
  7: 'domingos',
};

const colombiaDate = new Intl.DateTimeFormat('en-US', {
  timeZone: 'America/Bogota',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const pad = (n: number) => String(n).padStart(2, '0');

/** `YYYY-MM-DD` of the given instant in Colombia. */
export function colombiaToday(now: Date): string {
  const parts = Object.fromEntries(
    colombiaDate.formatToParts(now).map((part) => [part.type, part.value])
  );
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function periodMonthKey(
  period: Pick<PeriodRef, 'month' | 'year'>
): string {
  return `${period.year}-${pad(period.month + 1)}`;
}

export function weekdayOf(date: string): Weekday {
  const [year, month, day] = date.split('-').map(Number);
  const sundayBased = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return (((sundayBased + 6) % 7) + 1) as Weekday;
}

export function daysOfMonth(month: string): string[] {
  const [year, monthNumber] = month.split('-').map(Number);
  // Day 0 of the next month is the last day of this one.
  const count = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => `${month}-${pad(i + 1)}`);
}

export function addMonths(month: string, n: number): string {
  const [year, monthNumber] = month.split('-').map(Number);
  const total = year * 12 + (monthNumber - 1) + n;
  return `${Math.floor(total / 12)}-${pad((total % 12) + 1)}`;
}

export function formatMonth(month: string): string {
  const [year, monthNumber] = month.split('-').map(Number);
  return `${MONTH_NAMES[monthNumber - 1]} de ${year}`;
}

export function formatLongDate(date: string): string {
  const day = Number(date.slice(8, 10));
  return `${day} de ${formatMonth(date.slice(0, 7))}`;
}

export function capitalizeFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
