'use client';

import { useCallback, useEffect, useRef, type RefObject } from 'react';
import type { ReactNode } from 'react';
import type { ColumnarGridHandle } from '@/components/columnar-plan/columnar-grid';
import { RowActionsMenu } from '@/components/columnar-plan/row-actions-menu';
import { cellKey } from '@/lib/columnar-plan/cell-key';
import { resolveCell } from '@/lib/columnar-plan/grid-positions';
import type { PaymentSlots } from '@/lib/columnar-plan/fill-actions';
import type { ColumnarRow, MonthKey, PaymentView } from '@/types/columnar-plan';

export type RowMenuDialog =
  | {
      type: 'copy' | 'increase';
      rowId: string;
      monthKey: MonthKey;
      slots: PaymentSlots;
    }
  | { type: 'duplicate'; monthKey: MonthKey };

interface Options {
  gridRef: RefObject<ColumnarGridHandle>;
  monthKeys: MonthKey[];
  rows: readonly Pick<ColumnarRow, 'id' | 'section'>[];
  paymentView: PaymentView;
  cells: ReadonlyMap<string, number>;
  fillRight: (
    rowId: string,
    monthKey: MonthKey,
    slots: PaymentSlots
  ) => unknown;
  setRowHidden: (rowId: string, hidden: boolean) => unknown;
  removeRow: (rowId: string) => unknown;
  openDialog: (dialog: RowMenuDialog) => void;
}

/**
 * Devuelve un `renderRowMenu` de identidad estable: `ColumnarRow` lo compara
 * en su memo, y si cambiara con cada edición repintaría todas las filas
 * (SC-002). Los datos mutables se leen de un ref al momento de la acción.
 */
export function useRowMenuRenderer(options: Options) {
  const ref = useRef(options);
  useEffect(() => {
    ref.current = options;
  });

  return useCallback(
    (row: { id: string; name: string; isHidden?: boolean }) => {
      /**
       * Origen de la acción: la celda seleccionada en la fila (con las
       * subcolumnas que escribe) o, sin selección, Débito del primer mes con
       * valor.
       */
      const sourceFor = (
        rowId: string
      ): { monthKey: MonthKey; slots: PaymentSlots } => {
        const { gridRef, monthKeys, cells, rows, paymentView } = ref.current;
        const sel = gridRef.current?.getSelection();
        const row = rows.find((r) => r.id === rowId);
        if (sel?.rowId === rowId && row) {
          return {
            monthKey: sel.monthKey,
            slots: resolveCell(row, sel, paymentView).storage,
          };
        }
        return {
          monthKey:
            monthKeys.find(
              (mk) => (cells.get(cellKey(rowId, mk, 'debit')) ?? 0) !== 0
            ) ?? monthKeys[0],
          slots: ['debit'],
        };
      };
      const open = (d: RowMenuDialog) => ref.current.openDialog(d);
      return (
        <RowActionsMenu
          rowName={row.name}
          isHidden={row.isHidden ?? false}
          onToggleHidden={() =>
            void ref.current.setRowHidden(row.id, !row.isHidden)
          }
          onRemove={() => void ref.current.removeRow(row.id)}
          getSlots={() => sourceFor(row.id).slots}
          onFillRight={() => {
            const { monthKey, slots } = sourceFor(row.id);
            ref.current.fillRight(row.id, monthKey, slots);
          }}
          onCopyToMonths={() =>
            open({ type: 'copy', rowId: row.id, ...sourceFor(row.id) })
          }
          onIncrease={() =>
            open({ type: 'increase', rowId: row.id, ...sourceFor(row.id) })
          }
          onDuplicateMonth={() =>
            open({ type: 'duplicate', monthKey: sourceFor(row.id).monthKey })
          }
        />
      ) as ReactNode;
    },
    []
  );
}
