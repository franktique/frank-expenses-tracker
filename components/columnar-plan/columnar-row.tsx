'use client';

import { memo, type PointerEvent, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import type {
  ColumnarRow as RowModel,
  PaymentType,
  PaymentView,
} from '@/types/columnar-plan';
import {
  allowsNegative,
  cellKey,
  domCellId,
  isSplitRow,
  type CellSlot,
} from '@/lib/columnar-plan/cell-key';
import type { GridPosition } from '@/lib/columnar-plan/grid-positions';
import type { GridColumn } from '@/lib/columnar-plan/view-state';
import type { MoveDirection } from '@/hooks/use-columnar-grid-navigation';
import type { ColumnarComparison } from '@/lib/columnar-plan/compare';
import { ColumnarCell } from './columnar-cell';
import {
  RowTotalCells,
  YearTotalCell,
  sameRowTotals,
  type RowTotalsData,
} from './columnar-total-cells';

/** Rango destino de un relleno en curso (meses `from`..`to`, inclusive). */
export interface FillPreview {
  rowIds: ReadonlySet<string>;
  slots: readonly PaymentType[];
  fromMonthKey: number;
  toMonthKey: number;
}

export interface ColumnarRowProps {
  row: RowModel;
  columns: GridColumn[];
  totalsData: RowTotalsData;
  cells: ReadonlyMap<string, number>;
  pendingKeys: ReadonlySet<string>;
  paymentView: PaymentView;
  onCommit: (
    rowId: string,
    monthKey: number,
    paymentType: PaymentType,
    cents: number
  ) => void;
  errorKeys?: ReadonlySet<string>;
  /** Posiciones [desde, hasta] del rango seleccionado en esta fila. */
  selectedRange?: [GridPosition, GridPosition] | null;
  onMove?: (
    rowId: string,
    monthKey: number,
    dir: MoveDirection,
    slot: CellSlot
  ) => void;
  /** Menú "⋯"; debe ser estable (useCallback) para no romper el memo. */
  renderMenu?: (row: RowModel) => ReactNode;
  indent?: boolean;
  /** Solo las filas de gasto con categoría muestran valores reales. */
  comparison?: ColumnarComparison | null;
  /** Mes cuya columna completa está seleccionada desde el encabezado. */
  selectedMonthKey?: number | null;
  fillPreview?: FillPreview | null;
  /** Celda de esta fila que aloja el tirador de relleno, si le corresponde. */
  fillHandleAt?: { monthKey: number; slot: CellSlot } | null;
  /** Inicia el arrastre del tirador; debe ser estable (useCallback). */
  onFillStart?: (e: PointerEvent<HTMLElement>) => void;
}

const SLOT_RANK: Record<CellSlot, number> = { debit: 0, credit: 1, total: 2 };

const positionRank = (p: GridPosition) => p.monthKey * 3 + SLOT_RANK[p.slot];

/** ¿Alguna de las posiciones que cubre la celda cae dentro del rango? */
function inRange(
  range: [GridPosition, GridPosition] | null | undefined,
  monthKey: number,
  slots: CellSlot[]
): boolean {
  if (!range) return false;
  const lo = positionRank(range[0]);
  const hi = positionRank(range[1]);
  return slots.some((slot) => {
    const rank = positionRank({ monthKey, slot });
    return rank >= lo && rank <= hi;
  });
}

function ColumnarRowImpl({
  row,
  columns,
  totalsData,
  cells,
  pendingKeys,
  paymentView,
  onCommit,
  errorKeys,
  selectedRange,
  onMove,
  renderMenu,
  indent,
  comparison,
  selectedMonthKey,
  fillPreview,
  fillHandleAt,
  onFillStart,
}: ColumnarRowProps) {
  const split = paymentView === 'split';
  const expense = isSplitRow(row);

  const renderCell = (
    mk: number,
    slot: CellSlot,
    paymentType: PaymentType,
    opts: { readOnly?: boolean; colSpan?: number; covers: CellSlot[] }
  ) => {
    const key = cellKey(row.id, mk, paymentType);
    const debit = cells.get(cellKey(row.id, mk, 'debit')) ?? 0;
    const credit = cells.get(cellKey(row.id, mk, 'credit')) ?? 0;
    const pending =
      pendingKeys.has(key) ||
      (slot === 'total' &&
        expense &&
        pendingKeys.has(cellKey(row.id, mk, 'credit')));
    return (
      <ColumnarCell
        key={domCellId(row.id, mk, slot)}
        rowId={row.id}
        monthKey={mk}
        slot={slot}
        paymentType={paymentType}
        cents={
          slot === 'total' && expense ? debit + credit : (cells.get(key) ?? 0)
        }
        breakdown={expense ? { debit, credit } : undefined}
        readOnly={opts.readOnly}
        allowNegative={allowsNegative(row)}
        colSpan={opts.colSpan}
        pending={pending}
        saveError={
          errorKeys?.has(key) ||
          (slot === 'total' &&
            expense &&
            errorKeys?.has(cellKey(row.id, mk, 'credit')))
        }
        actual={comparison?.byCell.get(domCellId(row.id, mk, slot))}
        selected={inRange(selectedRange, mk, opts.covers)}
        monthSelected={selectedMonthKey === mk}
        fillTarget={
          !!fillPreview &&
          fillPreview.rowIds.has(row.id) &&
          mk >= fillPreview.fromMonthKey &&
          mk <= fillPreview.toMonthKey &&
          (slot === 'total' || fillPreview.slots.includes(paymentType))
        }
        showFillHandle={
          !!fillHandleAt &&
          fillHandleAt.monthKey === mk &&
          fillHandleAt.slot === slot
        }
        onFillStart={onFillStart}
        onMove={onMove}
        onCommit={onCommit}
      />
    );
  };

  return (
    <tr
      data-row={row.id}
      data-hidden-row={row.isHidden ? 'true' : undefined}
      className={cn('group', row.isHidden && 'opacity-50')}
    >
      <th
        scope="row"
        className={cn(
          'sticky left-0 z-10 h-9 min-w-[10rem] max-w-[16rem] border-b border-r bg-background px-2 text-left text-sm font-normal md:min-w-[14rem]',
          indent && 'pl-6'
        )}
      >
        <div className="flex items-center gap-1">
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="truncate">{row.name}</span>
            </TooltipTrigger>
            <TooltipContent>{row.name}</TooltipContent>
          </Tooltip>
          {row.categoryDeleted && (
            <span className="shrink-0 rounded bg-muted px-1 text-[10px] text-muted-foreground">
              categoría eliminada
            </span>
          )}
          <span className="ml-auto shrink-0">{renderMenu?.(row)}</span>
        </div>
      </th>
      {columns.map((col) => {
        if (col.kind === 'year') {
          return (
            <YearTotalCell
              key={`y${col.year}`}
              data={totalsData}
              year={col.year}
              paymentView={paymentView}
            />
          );
        }
        const mk = col.monthKey;
        if (!split) {
          return renderCell(mk, 'total', 'debit', {
            readOnly: expense,
            covers: ['total'],
          });
        }
        if (expense) {
          return [
            renderCell(mk, 'debit', 'debit', { covers: ['debit'] }),
            renderCell(mk, 'credit', 'credit', { covers: ['credit'] }),
          ];
        }
        return renderCell(mk, 'debit', 'debit', {
          colSpan: 2,
          covers: ['debit', 'credit'],
        });
      })}
      <RowTotalCells data={totalsData} paymentView={paymentView} />
    </tr>
  );
}

function sameRange(
  a: [GridPosition, GridPosition] | null | undefined,
  b: [GridPosition, GridPosition] | null | undefined
): boolean {
  if (!a || !b) return !a && !b;
  return (
    a[0].monthKey === b[0].monthKey &&
    a[0].slot === b[0].slot &&
    a[1].monthKey === b[1].monthKey &&
    a[1].slot === b[1].slot
  );
}

/** El relleno solo repinta las filas que participan en él. */
function sameFillPreview(
  a: FillPreview | null | undefined,
  b: FillPreview | null | undefined,
  rowId: string
): boolean {
  const inA = !!a && a.rowIds.has(rowId);
  const inB = !!b && b.rowIds.has(rowId);
  if (!inA && !inB) return true;
  if (!a || !b || inA !== inB) return false;
  return (
    a.fromMonthKey === b.fromMonthKey &&
    a.toMonthKey === b.toMonthKey &&
    a.slots.length === b.slots.length &&
    a.slots.every((s, i) => s === b.slots[i])
  );
}

// Solo se vuelve a renderizar si cambian los valores o el estado pendiente de
// SUS celdas; así editar una celda no repinta las demás filas.
function areEqual(a: ColumnarRowProps, b: ColumnarRowProps): boolean {
  if (
    a.row !== b.row ||
    a.columns !== b.columns ||
    !sameRowTotals(a.totalsData, b.totalsData, a.columns) ||
    a.paymentView !== b.paymentView ||
    a.onCommit !== b.onCommit ||
    a.onMove !== b.onMove ||
    !sameRange(a.selectedRange, b.selectedRange) ||
    a.renderMenu !== b.renderMenu ||
    a.indent !== b.indent ||
    a.selectedMonthKey !== b.selectedMonthKey ||
    a.onFillStart !== b.onFillStart ||
    a.fillHandleAt?.monthKey !== b.fillHandleAt?.monthKey ||
    a.fillHandleAt?.slot !== b.fillHandleAt?.slot ||
    !sameFillPreview(a.fillPreview, b.fillPreview, a.row.id)
  ) {
    return false;
  }
  for (const col of a.columns) {
    if (col.kind !== 'month') continue;
    const mk = col.monthKey;
    for (const slot of ['debit', 'credit'] as const) {
      const key = cellKey(a.row.id, mk, slot);
      if ((a.cells.get(key) ?? 0) !== (b.cells.get(key) ?? 0)) return false;
      if (a.pendingKeys.has(key) !== b.pendingKeys.has(key)) return false;
      if (!!a.errorKeys?.has(key) !== !!b.errorKeys?.has(key)) return false;
    }
    for (const slot of ['debit', 'credit', 'total'] as const) {
      const id = domCellId(a.row.id, mk, slot);
      const ra = a.comparison?.byCell.get(id);
      const rb = b.comparison?.byCell.get(id);
      if (
        ra !== rb &&
        (!ra ||
          !rb ||
          ra.budget !== rb.budget ||
          ra.spent !== rb.spent ||
          ra.diff !== rb.diff)
      ) {
        return false;
      }
    }
  }
  return true;
}

export const ColumnarRow = memo(ColumnarRowImpl, areEqual);
