const MESES: Record<string, number> = {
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

export const centavos = (n: number) => Math.round(n * 100) / 100;

/** "$1.234.567,89" (Nu, Falabella). Lanza si no es un monto. */
export function montoColombiano(texto: string): number {
  return monto(
    texto,
    /^-?\d{1,3}(\.\d{3})*(,\d{1,2})?$|^-?\d+(,\d{1,2})?$/,
    (t) => t.replace(/\./g, '').replace(',', '.')
  );
}

/** "$1,234,567" (Davivienda). Lanza si no es un monto. */
export function montoIngles(texto: string): number {
  return monto(
    texto,
    /^-?\d{1,3}(,\d{3})*(\.\d{1,2})?$|^-?\d+(\.\d{1,2})?$/,
    (t) => t.replace(/,/g, '')
  );
}

function monto(
  texto: string,
  forma: RegExp,
  aNumero: (t: string) => string
): number {
  const limpio = texto.replace(/[$\s+]/g, '').replace(/[−–]/g, '-');
  if (!forma.test(limpio)) throw new Error(`"${texto}" no es un monto`);
  return Number(aNumero(limpio));
}

const pad = (n: number) => String(n).padStart(2, '0');

export function fechaIso(anio: number, mes: number, dia: number): string {
  const f = new Date(Date.UTC(anio, mes - 1, dia));
  if (f.getUTCMonth() !== mes - 1 || f.getUTCDate() !== dia) {
    throw new Error(`${dia}/${mes}/${anio} no es una fecha`);
  }
  return `${anio}-${pad(mes)}-${pad(dia)}`;
}

/** "18 NOV 2026", "05 dic. 2026", "28Nov2026", "29/Oct/2026", "20/10/2026". */
export function fechaDeTexto(texto: string): string {
  const num = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(texto.trim());
  if (num) return fechaIso(+num[3], +num[2], +num[1]);
  const m = /^(\d{1,2})[\s/]*([a-záéíóú]{3})[a-z]*\.?[\s/]*(\d{4})$/i.exec(
    texto.trim()
  );
  const mes = m && MESES[m[2].toLowerCase()];
  if (!m || !mes) throw new Error(`"${texto}" no es una fecha`);
  return fechaIso(+m[3], mes, +m[1]);
}

const DIA = 86_400_000;

export function diasEntre(a: string, b: string): number {
  return Math.round((Date.parse(b) - Date.parse(a)) / DIA);
}

export function sumarDias(fecha: string, dias: number): string {
  return new Date(Date.parse(fecha) + dias * DIA).toISOString().slice(0, 10);
}

/** Mes (0-11) y año en que se paga un extracto. */
export function mesDePago(
  vence: string | null,
  corte: string
): { mes: number; anio: number } {
  if (vence) return { mes: +vence.slice(5, 7) - 1, anio: +vence.slice(0, 4) };
  const mesCorte = +corte.slice(5, 7) - 1;
  const anio = +corte.slice(0, 4);
  return mesCorte === 11
    ? { mes: 0, anio: anio + 1 }
    : { mes: mesCorte + 1, anio };
}

export function formatoPesos(n: number): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  })
    .format(n)
    .replace(/\s/g, '\u00a0');
}

const MES_CORTO = [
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

export function fechaCorta(iso: string, conAnio = false): string {
  const base = `${+iso.slice(8, 10)} ${MES_CORTO[+iso.slice(5, 7) - 1]}`;
  return conAnio ? `${base} ${iso.slice(0, 4)}` : base;
}
