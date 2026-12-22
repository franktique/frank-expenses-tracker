import {
  PAYMENT_TYPES,
  type ColumnarRow,
  type MonthKey,
  type PaymentType,
} from '@/types/columnar-plan';

export { PAYMENT_TYPES };
export type { PaymentType };

/** Subcolumna visible: un tipo de pago o el total del mes. */
export type CellSlot = PaymentType | 'total';

/** Única definición de la clave de celda: `<rowId>:<monthKey>:<paymentType>`. */
export const cellKey = (
  rowId: string,
  monthKey: MonthKey,
  paymentType: PaymentType
) => `${rowId}:${monthKey}:${paymentType}`;

/** Id de la celda en el DOM (incluye el slot visible, también `total`). */
export const domCellId = (rowId: string, monthKey: MonthKey, slot: CellSlot) =>
  `${rowId}:${monthKey}:${slot}`;

/** Inverso de `cellKey`/`domCellId`; `null` si la clave no tiene el formato. */
export function parseCellKey(
  key: string
): { rowId: string; monthKey: MonthKey; slot: CellSlot } | null {
  const match = /^(.+):(-?\d+):(debit|credit|total)$/.exec(key);
  if (!match) return null;
  return {
    rowId: match[1],
    monthKey: Number(match[2]),
    slot: match[3] as CellSlot,
  };
}

/** Solo las filas de gasto se dividen en Débito y Crédito. */
export const isSplitRow = (row: Pick<ColumnarRow, 'section'>): boolean =>
  row.section === 'expense';

/** Solo las filas de ahorro admiten montos negativos: representan retiros. */
export const allowsNegative = (row: Pick<ColumnarRow, 'section'>): boolean =>
  row.section === 'saving';
