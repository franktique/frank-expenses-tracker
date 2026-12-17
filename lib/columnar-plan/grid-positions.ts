import type {
  ColumnarRow,
  MonthKey,
  PaymentType,
  PaymentView,
} from '@/types/columnar-plan';
import { isSplitRow, type CellSlot } from './cell-key';

export interface GridPosition {
  monthKey: MonthKey;
  slot: CellSlot;
}

export interface ResolvedCell {
  rowId: string;
  monthKey: MonthKey;
  slot: CellSlot;
  /** Tipos de pago que escribe esta posición. */
  storage: PaymentType[];
  editable: boolean;
  /** Slot de la celda del DOM que contiene la posición. */
  domSlot: CellSlot;
}

/** Posiciones horizontales de los meses visibles, en orden. */
export function buildPositions(
  visibleMonthKeys: MonthKey[],
  paymentView: PaymentView
): GridPosition[] {
  const slots: CellSlot[] =
    paymentView === 'split' ? ['debit', 'credit'] : ['total'];
  return visibleMonthKeys.flatMap((monthKey) =>
    slots.map((slot) => ({ monthKey, slot }))
  );
}

export function resolveCell(
  row: Pick<ColumnarRow, 'id' | 'section'>,
  position: GridPosition,
  paymentView: PaymentView
): ResolvedCell {
  const base = { rowId: row.id, monthKey: position.monthKey };
  if (isSplitRow(row)) {
    if (paymentView === 'split') {
      const slot = position.slot === 'credit' ? 'credit' : 'debit';
      return { ...base, slot, storage: [slot], editable: true, domSlot: slot };
    }
    return {
      ...base,
      slot: 'total',
      storage: ['debit', 'credit'],
      editable: false,
      domSlot: 'total',
    };
  }
  if (paymentView === 'split') {
    return {
      ...base,
      slot: position.slot,
      storage: ['debit'],
      editable: position.slot === 'debit',
      domSlot: 'debit',
    };
  }
  return {
    ...base,
    slot: 'total',
    storage: ['debit'],
    editable: true,
    domSlot: 'total',
  };
}

/**
 * Siguiente posición en horizontal, saltando las que caen en la misma celda
 * del DOM (ingresos y ahorros en vista dividida). Devuelve el mismo índice
 * si no hay más celdas en esa dirección.
 */
export function stepHorizontal(
  row: Pick<ColumnarRow, 'id' | 'section'>,
  posIndex: number,
  delta: 1 | -1,
  positions: GridPosition[],
  paymentView: PaymentView
): number {
  const current = positions[posIndex];
  if (!current) return posIndex;
  const here = resolveCell(row, current, paymentView);
  for (let i = posIndex + delta; i >= 0 && i < positions.length; i += delta) {
    const next = resolveCell(row, positions[i], paymentView);
    if (next.monthKey !== here.monthKey || next.domSlot !== here.domSlot) {
      // Al ir hacia atrás se cae en la primera posición de la celda destino.
      let target = i;
      while (target > 0) {
        const prev = resolveCell(row, positions[target - 1], paymentView);
        if (prev.monthKey !== next.monthKey || prev.domSlot !== next.domSlot) {
          break;
        }
        target -= 1;
      }
      return delta === -1 ? target : i;
    }
  }
  return posIndex;
}
