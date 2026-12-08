'use client';

import { cn } from '@/lib/utils';
import { formatCop } from '@/lib/columnar-plan/money';
import type { PlanTotals } from '@/lib/columnar-plan/calculations';
import type { GridColumn } from '@/lib/columnar-plan/view-state';

export const CLOSING_VALUE_TITLE = 'Valor al cierre';

/** Totales de una fila (o agregado) que la grilla pinta a la derecha. */
export interface RowTotalsData {
  /** id de fila o agregado (`income`, `subgroup:<id>`, `cumulative`…) */
  id: string;
  yearTotals: Record<number, bigint> | undefined;
  total: bigint;
  /** null en filas de saldo (FR-015a) */
  average: bigint | null;
  /** Filas de saldo: Total y Total anual son el valor al cierre. */
  balance?: boolean;
}

export function rowTotalsData(
  totals: PlanTotals,
  id: string,
  balance = false
): RowTotalsData {
  return {
    id,
    yearTotals: totals.yearTotals[id],
    total: totals.rowTotal[id] ?? BigInt(0),
    average: totals.rowAverage[id] ?? null,
    balance,
  };
}

export function sameRowTotals(
  a: RowTotalsData,
  b: RowTotalsData,
  columns: GridColumn[]
): boolean {
  if (a.id !== b.id || a.total !== b.total || a.average !== b.average) {
    return false;
  }
  for (const col of columns) {
    if (
      col.kind === 'year' &&
      a.yearTotals?.[col.year] !== b.yearTotals?.[col.year]
    ) {
      return false;
    }
  }
  return true;
}

export function YearTotalCell({
  data,
  year,
  className,
  style,
}: {
  data: RowTotalsData;
  year: number;
  className?: string;
  style?: React.CSSProperties;
}) {
  return (
    <td
      data-year-total={`${data.id}:${year}`}
      title={data.balance ? CLOSING_VALUE_TITLE : undefined}
      style={style}
      className={cn(
        'h-9 min-w-[7rem] border-b border-r bg-muted/60 px-2 text-right text-sm font-medium tabular-nums',
        className
      )}
    >
      {formatCop(data.yearTotals?.[year] ?? BigInt(0))}
    </td>
  );
}

export function RowTotalCells({
  data,
  className,
  style,
}: {
  data: RowTotalsData;
  className?: string;
  style?: React.CSSProperties;
}) {
  const base = cn(
    'h-9 min-w-[7rem] border-b border-r px-2 text-right text-sm tabular-nums',
    className
  );
  return (
    <>
      <td
        data-row-total={data.id}
        title={data.balance ? CLOSING_VALUE_TITLE : undefined}
        style={style}
        className={cn(base, 'font-medium')}
      >
        {formatCop(data.total)}
      </td>
      <td data-row-average={data.id} style={style} className={base}>
        {data.average === null ? '—' : formatCop(data.average)}
      </td>
    </>
  );
}
