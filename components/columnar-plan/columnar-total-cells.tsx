'use client';

import { cn } from '@/lib/utils';
import { formatCop } from '@/lib/columnar-plan/money';
import type { PlanTotals } from '@/lib/columnar-plan/calculations';
import type { GridColumn } from '@/lib/columnar-plan/view-state';
import type { PaymentView } from '@/types/columnar-plan';

export const CLOSING_VALUE_TITLE = 'Valor al cierre';

type SubColumn = 'debit' | 'credit' | 'total';

export const SUBCOLUMNS: { slot: SubColumn; label: string }[] = [
  { slot: 'debit', label: 'Débito' },
  { slot: 'credit', label: 'Crédito' },
  { slot: 'total', label: 'Total' },
];

/** Totales de un tipo de pago de una fila o agregado dividido. */
export interface PaymentTotalsData {
  yearTotals: Record<number, bigint> | undefined;
  total: bigint;
  average: bigint;
}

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
  /** Presente en filas de gasto, subgrupos y `expense`. */
  parts?: { debit: PaymentTotalsData; credit: PaymentTotalsData };
}

function partOf(
  totals: PlanTotals,
  id: string,
  payment: 'debit' | 'credit'
): PaymentTotalsData {
  const key = `${id}:${payment}`;
  return {
    yearTotals: totals.yearTotals[key],
    total: totals.rowTotal[key] ?? BigInt(0),
    average: totals.rowAverage[key] ?? BigInt(0),
  };
}

export function rowTotalsData(
  totals: PlanTotals,
  id: string,
  balance = false
): RowTotalsData {
  const split = totals.rowTotal[`${id}:debit`] !== undefined;
  return {
    id,
    yearTotals: totals.yearTotals[id],
    total: totals.rowTotal[id] ?? BigInt(0),
    average: totals.rowAverage[id] ?? null,
    balance,
    parts: split
      ? {
          debit: partOf(totals, id, 'debit'),
          credit: partOf(totals, id, 'credit'),
        }
      : undefined,
  };
}

function samePart(
  a: PaymentTotalsData,
  b: PaymentTotalsData,
  columns: GridColumn[]
): boolean {
  if (a.total !== b.total || a.average !== b.average) return false;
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
  if (!a.parts || !b.parts) return !a.parts && !b.parts;
  return (
    samePart(a.parts.debit, b.parts.debit, columns) &&
    samePart(a.parts.credit, b.parts.credit, columns)
  );
}

/** Id del dato para una subcolumna: `<id>` es el total, `<id>:debit|credit`. */
const subId = (id: string, slot: SubColumn) =>
  slot === 'total' ? id : `${id}:${slot}`;

const valueOf = (
  data: RowTotalsData,
  slot: SubColumn,
  pick: (p: PaymentTotalsData | RowTotalsData) => bigint | null
): bigint | null => {
  if (slot === 'total' || !data.parts) return pick(data);
  return pick(data.parts[slot]);
};

export function YearTotalCell({
  data,
  year,
  paymentView = 'total',
  className,
  style,
}: {
  data: RowTotalsData;
  year: number;
  paymentView?: PaymentView;
  className?: string;
  style?: React.CSSProperties;
}) {
  const cls = cn(
    'h-9 min-w-[7rem] border-b border-r bg-muted/60 px-2 text-right text-sm font-medium tabular-nums',
    className
  );
  const title = data.balance ? CLOSING_VALUE_TITLE : undefined;
  const cell = (slot: SubColumn, colSpan?: number) => (
    <td
      key={slot}
      data-year-total={`${subId(data.id, slot)}:${year}`}
      data-col-year={year}
      data-subcol={slot}
      colSpan={colSpan}
      title={title}
      style={style}
      className={cls}
    >
      {formatCop(
        valueOf(data, slot, (p) => p.yearTotals?.[year] ?? BigInt(0)) ??
          BigInt(0)
      )}
    </td>
  );
  if (paymentView === 'split') {
    if (!data.parts) return cell('total', 3);
    return <>{SUBCOLUMNS.map(({ slot }) => cell(slot))}</>;
  }
  return cell('total');
}

export function RowTotalCells({
  data,
  paymentView = 'total',
  className,
  style,
}: {
  data: RowTotalsData;
  paymentView?: PaymentView;
  className?: string;
  style?: React.CSSProperties;
}) {
  const base = cn(
    'h-9 min-w-[7rem] border-b border-r px-2 text-right text-sm tabular-nums',
    className
  );
  const title = data.balance ? CLOSING_VALUE_TITLE : undefined;

  const group = (kind: 'total' | 'average') => {
    const cell = (slot: SubColumn, colSpan?: number) => {
      const value =
        kind === 'total'
          ? valueOf(data, slot, (p) => p.total)
          : valueOf(data, slot, (p) => p.average);
      const attrs =
        kind === 'total'
          ? { 'data-row-total': subId(data.id, slot) }
          : { 'data-row-average': subId(data.id, slot) };
      return (
        <td
          key={slot}
          {...attrs}
          data-col-summary={kind}
          data-subcol={slot}
          colSpan={colSpan}
          title={kind === 'total' ? title : undefined}
          style={style}
          className={cn(base, kind === 'total' && 'font-medium')}
        >
          {value === null ? '—' : formatCop(value)}
        </td>
      );
    };
    // Cada grupo va en su propio fragmento para que las claves por subcolumna
    // (`total` incluida) no choquen entre Total y Promedio.
    if (paymentView === 'split') {
      if (!data.parts) return <>{cell('total', 3)}</>;
      return <>{SUBCOLUMNS.map(({ slot }) => cell(slot))}</>;
    }
    return <>{cell('total')}</>;
  };

  return (
    <>
      {group('total')}
      {group('average')}
    </>
  );
}
