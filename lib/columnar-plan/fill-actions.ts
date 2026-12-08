import { COLUMNAR_LIMITS, type MonthKey } from '@/types/columnar-plan';
import { formatMonthLabel } from './months';
import type { CellChangeRecord } from './undo-stack';

type Cells = ReadonlyMap<string, number>;

const get = (cells: Cells, rowId: string, mk: MonthKey) =>
  cells.get(`${rowId}:${mk}`) ?? 0;

const MAX_CENTS = BigInt(COLUMNAR_LIMITS.MAX_AMOUNT) * BigInt(100);
const BP_BASE = BigInt(10000);
const CENTS_PER_PESO = BigInt(100);
const TWO = BigInt(2);

// El target de tsconfig no admite `**` sobre bigint.
function bigPow(base: bigint, exp: number): bigint {
  let out = BigInt(1);
  for (let i = 0; i < exp; i++) out *= base;
  return out;
}

function diff(
  rowId: string,
  monthKey: MonthKey,
  before: number,
  after: number
): CellChangeRecord[] {
  return before === after ? [] : [{ rowId, monthKey, before, after }];
}

/** Copia el valor del mes origen a todos los meses posteriores del plan. */
export function fillRight(
  rowId: string,
  fromMonthKey: MonthKey,
  monthKeys: readonly MonthKey[],
  cells: Cells
): CellChangeRecord[] {
  const value = get(cells, rowId, fromMonthKey);
  return monthKeys
    .filter((mk) => mk > fromMonthKey)
    .flatMap((mk) => diff(rowId, mk, get(cells, rowId, mk), value));
}

/** Aplica el valor del mes origen solo a los meses destino elegidos. */
export function copyToMonths(
  rowId: string,
  sourceMonthKey: MonthKey,
  targetMonthKeys: readonly MonthKey[],
  cells: Cells
): CellChangeRecord[] {
  const value = get(cells, rowId, sourceMonthKey);
  return targetMonthKeys
    .filter((mk) => mk !== sourceMonthKey)
    .flatMap((mk) => diff(rowId, mk, get(cells, rowId, mk), value));
}

/**
 * `cents × ((10000 + bp) / 10000)^k`, en bigint, redondeado al peso entero
 * con la mitad hacia arriba (R8). Devuelve centavos.
 */
export function applyIncrease(
  cents: number,
  basisPoints: number,
  k: number
): number {
  if (cents === 0) return 0;
  const num = BigInt(cents) * bigPow(BP_BASE + BigInt(basisPoints), k);
  const den = bigPow(BP_BASE, k) * CENTS_PER_PESO;
  // floor((2·num + den) / (2·den)) = mitad hacia arriba (num ≥ 0).
  const pesos = (TWO * num + den) / (TWO * den);
  const result = pesos * CENTS_PER_PESO;
  return Number(result > MAX_CENTS ? MAX_CENTS : result);
}

export interface IncreaseParams {
  startMonthKey: MonthKey;
  basisPoints: number;
  repeatEvery12: boolean;
}

const exponentFor = (mk: MonthKey, p: IncreaseParams) =>
  p.repeatEvery12 ? Math.floor((mk - p.startMonthKey) / 12) + 1 : 1;

export function increaseRow(
  params: IncreaseParams & {
    rowId: string;
    monthKeys: readonly MonthKey[];
    cells: Cells;
  }
): CellChangeRecord[] {
  return params.monthKeys
    .filter((mk) => mk >= params.startMonthKey)
    .flatMap((mk) => {
      const before = get(params.cells, params.rowId, mk);
      return diff(
        params.rowId,
        mk,
        before,
        applyIncrease(before, params.basisPoints, exponentFor(mk, params))
      );
    });
}

function factorLabel(basisPoints: number, k: number): string {
  const num = bigPow(BP_BASE + BigInt(basisPoints), k);
  const digits = 4 * k;
  const s = num.toString().padStart(digits + 1, '0');
  const whole = s.slice(0, s.length - digits);
  const frac = s.slice(s.length - digits).replace(/0+$/, '');
  return frac ? `${whole},${frac}` : whole;
}

/** "jul 2027–jun 2028 ×1,05" por tramo; el último se recorta al plan. */
export function previewIncreaseFactors(
  params: IncreaseParams & { lastMonthKey: MonthKey }
): string[] {
  const { startMonthKey: start, lastMonthKey: last } = params;
  if (last < start) return [];
  const label = (from: MonthKey, to: MonthKey, k: number) =>
    `${formatMonthLabel(from)}–${formatMonthLabel(to)} ×${factorLabel(params.basisPoints, k)}`;
  if (!params.repeatEvery12) return [label(start, last, 1)];
  const out: string[] = [];
  for (let from = start, k = 1; from <= last; from += 12, k++) {
    out.push(label(from, Math.min(from + 11, last), k));
  }
  return out;
}

/** Copia todas las filas (incluidas las ocultas) de un mes a otro del plan. */
export function duplicateMonth(
  sourceMonthKey: MonthKey,
  targetMonthKey: MonthKey,
  allRowIds: readonly string[],
  cells: Cells,
  monthKeys: readonly MonthKey[]
): CellChangeRecord[] {
  if (
    sourceMonthKey === targetMonthKey ||
    !monthKeys.includes(targetMonthKey)
  ) {
    return [];
  }
  return allRowIds.flatMap((rowId) =>
    diff(
      rowId,
      targetMonthKey,
      get(cells, rowId, targetMonthKey),
      get(cells, rowId, sourceMonthKey)
    )
  );
}

export function clearMonth(
  monthKey: MonthKey,
  allRowIds: readonly string[],
  cells: Cells
): CellChangeRecord[] {
  return allRowIds.flatMap((rowId) =>
    diff(rowId, monthKey, get(cells, rowId, monthKey), 0)
  );
}

/** Duplicar al siguiente agrega un mes: no permitido al llegar al límite. */
export const canDuplicateToNext = (monthCount: number) =>
  monthCount < COLUMNAR_LIMITS.MAX_MONTHS;
