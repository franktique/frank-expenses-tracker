import {
  COLUMNAR_LIMITS,
  PAYMENT_TYPES,
  type ColumnarRow,
  type MonthKey,
  type PaymentType,
  type PaymentView,
} from '@/types/columnar-plan';
import { cellKey, isSplitRow } from './cell-key';
import { resolveCell, type GridPosition } from './grid-positions';
import { formatMonthLabel, fromMonthKey } from './months';
import type { CellChangeRecord } from './undo-stack';

type Cells = ReadonlyMap<string, number>;

const PAYMENT_LABELS: Record<PaymentType, string> = {
  debit: 'Débito',
  credit: 'Crédito',
};

/** "Débito", "Crédito" o "Ambas": la subcolumna que afecta una acción. */
export function describeSlots(slots: PaymentSlots): string {
  return slots.length === 1 ? PAYMENT_LABELS[slots[0]] : 'Ambas';
}

/** Subcolumnas que escribe una acción: una sola o ambas. */
export type PaymentSlots = readonly PaymentType[];

const get = (
  cells: Cells,
  rowId: string,
  mk: MonthKey,
  paymentType: PaymentType
) => cells.get(cellKey(rowId, mk, paymentType)) ?? 0;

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
  paymentType: PaymentType,
  before: number,
  after: number
): CellChangeRecord[] {
  return before === after
    ? []
    : [{ rowId, monthKey, paymentType, before, after }];
}

/**
 * Copia el valor del mes origen a todos los meses posteriores del plan; cada
 * subcolumna toma su propio valor de origen.
 */
export function fillRight(
  rowId: string,
  fromMonthKey: MonthKey,
  slots: PaymentSlots,
  monthKeys: readonly MonthKey[],
  cells: Cells
): CellChangeRecord[] {
  return slots.flatMap((pt) => {
    const value = get(cells, rowId, fromMonthKey, pt);
    return monthKeys
      .filter((mk) => mk > fromMonthKey)
      .flatMap((mk) => diff(rowId, mk, pt, get(cells, rowId, mk, pt), value));
  });
}

/** Aplica el valor del mes origen solo a los meses destino elegidos. */
export function copyToMonths(
  rowId: string,
  sourceMonthKey: MonthKey,
  targetMonthKeys: readonly MonthKey[],
  slots: PaymentSlots,
  cells: Cells
): CellChangeRecord[] {
  return slots.flatMap((pt) => {
    const value = get(cells, rowId, sourceMonthKey, pt);
    return targetMonthKeys
      .filter((mk) => mk !== sourceMonthKey)
      .flatMap((mk) => diff(rowId, mk, pt, get(cells, rowId, mk, pt), value));
  });
}

/**
 * `cents × ((10000 + bp) / 10000)^k`, en bigint, redondeado al peso entero
 * con la mitad alejándose de cero. Devuelve centavos con el signo original.
 */
export function applyIncrease(
  cents: number,
  basisPoints: number,
  k: number
): number {
  if (cents === 0) return 0;
  if (cents < 0) return 0 - applyIncrease(-cents, basisPoints, k);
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
    slots: PaymentSlots;
    monthKeys: readonly MonthKey[];
    cells: Cells;
  }
): CellChangeRecord[] {
  return params.slots.flatMap((pt) =>
    params.monthKeys
      .filter((mk) => mk >= params.startMonthKey)
      .flatMap((mk) => {
        const before = get(params.cells, params.rowId, mk, pt);
        return diff(
          params.rowId,
          mk,
          pt,
          before,
          applyIncrease(before, params.basisPoints, exponentFor(mk, params))
        );
      })
  );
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

/** Copia ambas subcolumnas de todas las filas (incluidas las ocultas). */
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
    PAYMENT_TYPES.flatMap((pt) =>
      diff(
        rowId,
        targetMonthKey,
        pt,
        get(cells, rowId, targetMonthKey, pt),
        get(cells, rowId, sourceMonthKey, pt)
      )
    )
  );
}

/** Vacía ambas subcolumnas de todas las filas del mes. */
export function clearMonth(
  monthKey: MonthKey,
  allRowIds: readonly string[],
  cells: Cells
): CellChangeRecord[] {
  return allRowIds.flatMap((rowId) =>
    PAYMENT_TYPES.flatMap((pt) =>
      diff(rowId, monthKey, pt, get(cells, rowId, monthKey, pt), 0)
    )
  );
}

/** Duplicar al siguiente agrega un mes: no permitido al llegar al límite. */
export const canDuplicateToNext = (monthCount: number) =>
  monthCount < COLUMNAR_LIMITS.MAX_MONTHS;

type FillRow = Pick<ColumnarRow, 'id' | 'section'>;

/** Origen del relleno: celdas seleccionadas o un mes completo del encabezado. */
export type FillSource =
  | { kind: 'range'; rowIds: readonly string[]; positions: GridPosition[] }
  | { kind: 'month'; monthKey: MonthKey };

/** Columna sobre la que se suelta el tirador. */
export type DropTarget =
  | { kind: 'month'; monthKey: MonthKey }
  | { kind: 'year'; year: number }
  | { kind: 'summary' };

export interface FillPlan {
  changes: CellChangeRecord[];
  targetMonthKeys: MonthKey[];
  /** Cambios que caen en meses de años colapsados. */
  collapsedChanged: number;
}

export interface FillSlotSource {
  rowId: string;
  paymentType: PaymentType;
  sourceMonthKey: MonthKey;
}

const EMPTY_PLAN: FillPlan = {
  changes: [],
  targetMonthKeys: [],
  collapsedChanged: 0,
};

/** Último mes de la selección: desde él empiezan los meses destino. */
export function lastSelectedMonthKey(source: FillSource): MonthKey | null {
  if (source.kind === 'month') return source.monthKey;
  return source.positions.length === 0
    ? null
    : Math.max(...source.positions.map((p) => p.monthKey));
}

/**
 * Celda origen de cada fila y subcolumna: la seleccionada más a la derecha.
 * Las filas sin división copian su único valor; la subcolumna Total aporta
 * ambos tipos de pago, cada uno desde su propio origen. Un mes completo cubre
 * todas las filas recibidas, en ambas subcolumnas.
 */
export function fillSourcesFromSelection(
  source: FillSource,
  rows: readonly FillRow[],
  paymentView: PaymentView
): FillSlotSource[] {
  if (source.kind === 'month') {
    return rows.flatMap((row) =>
      (isSplitRow(row) ? PAYMENT_TYPES : (['debit'] as const)).map(
        (paymentType) => ({
          rowId: row.id,
          paymentType,
          sourceMonthKey: source.monthKey,
        })
      )
    );
  }
  const rowById = new Map(rows.map((r) => [r.id, r]));
  const out: FillSlotSource[] = [];
  for (const rowId of source.rowIds) {
    const row = rowById.get(rowId);
    if (!row) continue;
    const rightmost = new Map<PaymentType, MonthKey>();
    for (const position of source.positions) {
      const { storage } = resolveCell(row, position, paymentView);
      for (const paymentType of storage) {
        const seen = rightmost.get(paymentType);
        if (seen === undefined || position.monthKey > seen) {
          rightmost.set(paymentType, position.monthKey);
        }
      }
    }
    for (const paymentType of PAYMENT_TYPES) {
      const sourceMonthKey = rightmost.get(paymentType);
      if (sourceMonthKey !== undefined) {
        out.push({ rowId, paymentType, sourceMonthKey });
      }
    }
  }
  return out;
}

/**
 * Mes final del relleno según la columna donde se suelta el tirador. Un mes
 * se resuelve a sí mismo; la columna de un año, a su último mes del plan;
 * Total/Promedio o un mes más allá del plan, al último mes. Devuelve `null`
 * si el destino no queda a la derecha del último mes seleccionado.
 */
export function resolveDropMonth(
  dropTarget: DropTarget,
  planMonthKeys: readonly MonthKey[],
  lastSelected?: MonthKey | null
): MonthKey | null {
  if (planMonthKeys.length === 0) return null;
  const lastPlan = planMonthKeys[planMonthKeys.length - 1];
  let resolved: MonthKey | null;
  if (dropTarget.kind === 'month') {
    const { monthKey } = dropTarget;
    resolved =
      monthKey > lastPlan
        ? lastPlan
        : planMonthKeys.includes(monthKey)
          ? monthKey
          : null;
  } else if (dropTarget.kind === 'year') {
    const inYear = planMonthKeys.filter(
      (mk) => fromMonthKey(mk).year === dropTarget.year
    );
    resolved = inYear.length > 0 ? inYear[inYear.length - 1] : null;
  } else {
    resolved = lastPlan;
  }
  if (resolved === null) return null;
  return lastSelected != null && resolved <= lastSelected ? null : resolved;
}

export interface PlanFillParams {
  source: FillSource;
  lastSelectedMonthKey: MonthKey;
  dropMonthKey: MonthKey | null;
  /** Filas enfocables (visibles, sin colapsar ni agregadas), en orden. */
  rows: readonly FillRow[];
  planMonthKeys: readonly MonthKey[];
  cells: Cells;
  collapsedYears: readonly number[];
  paymentView: PaymentView;
}

/**
 * Cambios de un relleno: cada subcolumna origen se copia a los meses del plan
 * en `(lastSelectedMonthKey, dropMonthKey]`, incluidos los de años colapsados.
 * Un origen vacío copia 0; solo las celdas distintas generan cambio.
 */
export function planFill(params: PlanFillParams): FillPlan {
  const { lastSelectedMonthKey: last, dropMonthKey, collapsedYears } = params;
  if (dropMonthKey === null || dropMonthKey <= last) return EMPTY_PLAN;
  const targetMonthKeys = params.planMonthKeys.filter(
    (mk) => mk > last && mk <= dropMonthKey
  );
  const sources = fillSourcesFromSelection(
    params.source,
    params.rows,
    params.paymentView
  );
  const collapsed = new Set(collapsedYears);
  const changes = sources.flatMap((s) => {
    const value = get(params.cells, s.rowId, s.sourceMonthKey, s.paymentType);
    return targetMonthKeys.flatMap((mk) =>
      diff(
        s.rowId,
        mk,
        s.paymentType,
        get(params.cells, s.rowId, mk, s.paymentType),
        value
      )
    );
  });
  return {
    changes,
    targetMonthKeys,
    collapsedChanged: changes.filter((c) =>
      collapsed.has(fromMonthKey(c.monthKey).year)
    ).length,
  };
}

/** Relleno por teclado: hasta el último mes del plan. */
export function fillToEnd(
  params: Omit<PlanFillParams, 'dropMonthKey'>
): FillPlan {
  return planFill({
    ...params,
    dropMonthKey: params.planMonthKeys[params.planMonthKeys.length - 1] ?? null,
  });
}

export const FILL_UNDO_LABEL = 'Rellenar con tirador';

/** "N celdas rellenadas" (+ " · M en años colapsados"); `null` sin cambios. */
export function describeFillResult(plan: FillPlan): string | null {
  const n = plan.changes.length;
  if (n === 0) return null;
  const base = `${n} ${n === 1 ? 'celda rellenada' : 'celdas rellenadas'}`;
  return plan.collapsedChanged > 0
    ? `${base} · ${plan.collapsedChanged} en años colapsados`
    : base;
}
