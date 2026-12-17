'use client';

import { AlertTriangle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatCop } from '@/lib/columnar-plan/money';
import type { PlanTotals } from '@/lib/columnar-plan/calculations';
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import type { MonthKey, PaymentView } from '@/types/columnar-plan';
import type { GridColumn } from '@/lib/columnar-plan/view-state';
import {
  RowTotalCells,
  YearTotalCell,
  rowTotalsData,
} from './columnar-total-cells';

type FooterAggregate =
  | 'net'
  | 'cumulative'
  | 'cumulativeSavings'
  | 'availablePlusSaved';

const ROW_HEIGHT = 36;

const FOOTER_ROWS: {
  id: FooterAggregate;
  label: string;
  series: (t: PlanTotals) => Record<MonthKey, bigint>;
}[] = [
  { id: 'net', label: 'Neto del mes', series: (t) => t.net },
  {
    id: 'cumulative',
    label: 'Saldo acumulado',
    series: (t) => t.cumulativeBalance,
  },
  {
    id: 'cumulativeSavings',
    label: 'Ahorro acumulado',
    series: (t) => t.cumulativeSavings,
  },
  {
    id: 'availablePlusSaved',
    label: 'Total disponible + ahorrado',
    series: (t) => t.availablePlusSaved,
  },
];

export function ColumnarTotalsFooter({
  columns,
  totals,
  paymentView = 'total',
}: {
  columns: GridColumn[];
  totals: PlanTotals;
  paymentView?: PaymentView;
}) {
  const zero = BigInt(0);
  return (
    <tfoot>
      {FOOTER_ROWS.map((def, index) => {
        // Cada fila fija se apila sobre la siguiente (sticky bottom).
        const bottom = (FOOTER_ROWS.length - 1 - index) * ROW_HEIGHT;
        const series = def.series(totals);
        const data = rowTotalsData(totals, def.id, def.id !== 'net');
        return (
          <tr key={def.id}>
            <th
              scope="row"
              style={{ bottom }}
              className="sticky left-0 z-30 h-9 min-w-[10rem] max-w-[16rem] border-r border-t bg-muted px-2 text-left text-sm font-semibold md:min-w-[14rem]"
            >
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="block truncate">{def.label}</span>
                </TooltipTrigger>
                <TooltipContent>{def.label}</TooltipContent>
              </Tooltip>
            </th>
            {columns.map((col) => {
              if (col.kind === 'year') {
                return (
                  <YearTotalCell
                    key={`y${col.year}`}
                    data={data}
                    year={col.year}
                    paymentView={paymentView}
                    style={{ bottom }}
                    className="sticky z-20 border-b-0 border-t"
                  />
                );
              }
              const mk = col.monthKey;
              const value = series[mk] ?? zero;
              const checksNegative =
                def.id === 'net' || def.id === 'cumulative';
              const negative = checksNegative && value < zero;
              const first =
                def.id === 'cumulative' && totals.firstNegativeMonthKey === mk;
              return (
                <td
                  key={mk}
                  data-aggregate={def.id}
                  data-month={mk}
                  data-col-month={mk}
                  colSpan={paymentView === 'split' ? 2 : undefined}
                  data-negative={negative ? 'true' : undefined}
                  data-first-negative={first ? 'true' : undefined}
                  style={{ bottom }}
                  className={cn(
                    'sticky z-20 h-9 min-w-[7rem] border-t bg-muted px-2 text-right text-sm font-medium tabular-nums',
                    negative && 'text-destructive'
                  )}
                >
                  <span className="inline-flex items-center justify-end gap-1">
                    {first && (
                      <AlertTriangle
                        className="h-3.5 w-3.5"
                        aria-label="Primer mes con saldo negativo"
                      />
                    )}
                    {formatCop(value)}
                  </span>
                </td>
              );
            })}
            <RowTotalCells
              data={data}
              paymentView={paymentView}
              style={{ bottom }}
              className="sticky z-20 border-b-0 border-t bg-muted"
            />
          </tr>
        );
      })}
    </tfoot>
  );
}
