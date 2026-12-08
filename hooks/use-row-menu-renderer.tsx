'use client';

import { useCallback, useEffect, useRef, type RefObject } from 'react';
import type { ReactNode } from 'react';
import type { ColumnarGridHandle } from '@/components/columnar-plan/columnar-grid';
import { RowActionsMenu } from '@/components/columnar-plan/row-actions-menu';
import type { MonthKey } from '@/types/columnar-plan';

export type RowMenuDialog =
  | { type: 'copy' | 'increase'; rowId: string; monthKey: MonthKey }
  | { type: 'duplicate'; monthKey: MonthKey };

interface Options {
  gridRef: RefObject<ColumnarGridHandle>;
  monthKeys: MonthKey[];
  cells: ReadonlyMap<string, number>;
  fillRight: (rowId: string, monthKey: MonthKey) => unknown;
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
      const sourceMonthFor = (rowId: string): MonthKey => {
        const { gridRef, monthKeys, cells } = ref.current;
        const sel = gridRef.current?.getSelection();
        if (sel?.rowId === rowId) return sel.monthKey;
        return (
          monthKeys.find((mk) => (cells.get(`${rowId}:${mk}`) ?? 0) !== 0) ??
          monthKeys[0]
        );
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
          onFillRight={() =>
            ref.current.fillRight(row.id, sourceMonthFor(row.id))
          }
          onCopyToMonths={() =>
            open({
              type: 'copy',
              rowId: row.id,
              monthKey: sourceMonthFor(row.id),
            })
          }
          onIncrease={() =>
            open({
              type: 'increase',
              rowId: row.id,
              monthKey: sourceMonthFor(row.id),
            })
          }
          onDuplicateMonth={() =>
            open({ type: 'duplicate', monthKey: sourceMonthFor(row.id) })
          }
        />
      ) as ReactNode;
    },
    []
  );
}
