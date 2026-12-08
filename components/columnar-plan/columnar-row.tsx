'use client';

import { memo, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import type { ColumnarRow as RowModel } from '@/types/columnar-plan';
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

export interface ColumnarRowProps {
  row: RowModel;
  columns: GridColumn[];
  totalsData: RowTotalsData;
  cells: ReadonlyMap<string, number>;
  pendingKeys: ReadonlySet<string>;
  onCommit: (rowId: string, monthKey: number, cents: number) => void;
  errorKeys?: ReadonlySet<string>;
  /** Rango seleccionado [desde, hasta] en esta fila. */
  selectedRange?: [number, number] | null;
  onMove?: (rowId: string, monthKey: number, dir: MoveDirection) => void;
  /** Menú "⋯"; debe ser estable (useCallback) para no romper el memo. */
  renderMenu?: (row: RowModel) => ReactNode;
  indent?: boolean;
  /** Solo las filas de gasto con categoría muestran valores reales. */
  comparison?: ColumnarComparison | null;
}

function ColumnarRowImpl({
  row,
  columns,
  totalsData,
  cells,
  pendingKeys,
  onCommit,
  errorKeys,
  selectedRange,
  onMove,
  renderMenu,
  indent,
  comparison,
}: ColumnarRowProps) {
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
            />
          );
        }
        const mk = col.monthKey;
        const key = `${row.id}:${mk}`;
        return (
          <ColumnarCell
            key={mk}
            rowId={row.id}
            monthKey={mk}
            cents={cells.get(key) ?? 0}
            pending={pendingKeys.has(key)}
            saveError={errorKeys?.has(key)}
            actual={comparison?.byRowMonth.get(key)}
            selected={
              !!selectedRange &&
              mk >= selectedRange[0] &&
              mk <= selectedRange[1]
            }
            onMove={onMove}
            onCommit={onCommit}
          />
        );
      })}
      <RowTotalCells data={totalsData} />
    </tr>
  );
}

// Solo se vuelve a renderizar si cambian los valores o el estado pendiente de
// SUS celdas; así editar una celda no repinta las demás filas.
function areEqual(a: ColumnarRowProps, b: ColumnarRowProps): boolean {
  if (
    a.row !== b.row ||
    a.columns !== b.columns ||
    !sameRowTotals(a.totalsData, b.totalsData, a.columns) ||
    a.onCommit !== b.onCommit ||
    a.onMove !== b.onMove ||
    a.selectedRange?.[0] !== b.selectedRange?.[0] ||
    a.selectedRange?.[1] !== b.selectedRange?.[1] ||
    a.renderMenu !== b.renderMenu ||
    a.indent !== b.indent
  ) {
    return false;
  }
  for (const col of a.columns) {
    if (col.kind !== 'month') continue;
    const mk = col.monthKey;
    const key = `${a.row.id}:${mk}`;
    if ((a.cells.get(key) ?? 0) !== (b.cells.get(key) ?? 0)) return false;
    if (a.pendingKeys.has(key) !== b.pendingKeys.has(key)) return false;
    if (!!a.errorKeys?.has(key) !== !!b.errorKeys?.has(key)) return false;
    const ra = a.comparison?.byRowMonth.get(key);
    const rb = b.comparison?.byRowMonth.get(key);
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
  return true;
}

export const ColumnarRow = memo(ColumnarRowImpl, areEqual);
