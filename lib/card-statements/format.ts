const MONTHS: Record<string, number> = {
  ene: 1,
  jan: 1,
  feb: 2,
  mar: 3,
  abr: 4,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  ago: 8,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dic: 12,
  dec: 12,
};

export const toCents = (n: number) => Math.round(n * 100) / 100;

/** "$1.234.567,89" (Nu, Falabella). Lanza si no es un monto. */
export function parseColombianAmount(text: string): number {
  return amount(
    text,
    /^-?\d{1,3}(\.\d{3})*(,\d{1,2})?$|^-?\d+(,\d{1,2})?$/,
    (t) => t.replace(/\./g, '').replace(',', '.')
  );
}

/** "$1,234,567" (Davivienda). Lanza si no es un monto. */
export function parseEnglishAmount(text: string): number {
  return amount(
    text,
    /^-?\d{1,3}(,\d{3})*(\.\d{1,2})?$|^-?\d+(\.\d{1,2})?$/,
    (t) => t.replace(/,/g, '')
  );
}

function amount(
  text: string,
  shape: RegExp,
  toNumber: (t: string) => string
): number {
  const clean = text.replace(/[$\s+]/g, '').replace(/[−–]/g, '-');
  if (!shape.test(clean)) throw new Error(`"${text}" no es un monto`);
  return Number(toNumber(clean));
}

const pad = (n: number) => String(n).padStart(2, '0');

export function isoDate(year: number, month: number, day: number): string {
  const f = new Date(Date.UTC(year, month - 1, day));
  if (f.getUTCMonth() !== month - 1 || f.getUTCDate() !== day) {
    throw new Error(`${day}/${month}/${year} no es una fecha`);
  }
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** "18 NOV 2026", "05 dic. 2026", "28Nov2026", "29/Oct/2026", "20/10/2026". */
export function parseDate(text: string): string {
  const num = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim());
  if (num) return isoDate(+num[3], +num[2], +num[1]);
  const m = /^(\d{1,2})[\s/]*([a-záéíóú]{3})[a-z]*\.?[\s/]*(\d{4})$/i.exec(
    text.trim()
  );
  const month = m && MONTHS[m[2].toLowerCase()];
  if (!m || !month) throw new Error(`"${text}" no es una fecha`);
  return isoDate(+m[3], month, +m[1]);
}

const DAY_MS = 86_400_000;

export function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / DAY_MS);
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(date) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Mes (0-11) y año en que se paga un extracto. */
export function paymentMonthOf(
  dueDate: string | null,
  cutoff: string
): { month: number; year: number } {
  if (dueDate)
    return { month: +dueDate.slice(5, 7) - 1, year: +dueDate.slice(0, 4) };
  const cutoffMonth = +cutoff.slice(5, 7) - 1;
  const year = +cutoff.slice(0, 4);
  return cutoffMonth === 11
    ? { month: 0, year: year + 1 }
    : { month: cutoffMonth + 1, year };
}

export function formatPesos(n: number): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })
    .format(n)
    .replace(/\s/g, '\u00a0');
}

const SHORT_MONTHS = [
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
];

export function shortDate(iso: string, withYear = false): string {
  const base = `${+iso.slice(8, 10)} ${SHORT_MONTHS[+iso.slice(5, 7) - 1]}`;
  return withYear ? `${base} ${iso.slice(0, 4)}` : base;
}
