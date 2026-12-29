'use client';

import { ChevronDown, TrendingUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { buildBreakdown } from '@/lib/weekday-expenses/week/breakdown';
import type { Measure, SummaryResponse } from '@/types/weekday-expenses';

interface PeriodBreakdownProps {
  summary: SummaryResponse;
  measure: Measure;
}

export function PeriodBreakdown({ summary, measure }: PeriodBreakdownProps) {
  const breakdown = buildBreakdown(summary, measure);
  if (!breakdown) return null;

  return (
    <Collapsible className="space-y-2">
      <CollapsibleTrigger asChild>
        <Button
          variant="outline"
          // Only as wide as its text, so that the floating button in the bottom
          // right corner cannot cover it.
          className="group hover:bg-muted hover:text-foreground"
        >
          Comparar por periodo
          <ChevronDown
            aria-hidden="true"
            className="group-data-[state=open]:rotate-180"
          />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-2">
        {/* Not `ui/table`: its own scrolling wrapper would leave this region
            unable to scroll with the keyboard. */}
        <div
          role="region"
          aria-label="Gasto por periodo y día de la semana"
          tabIndex={0}
          className="relative w-full overflow-x-auto rounded-md border focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="border-b">
                <th
                  scope="col"
                  className="sticky left-0 z-10 bg-background p-2 text-left font-medium"
                >
                  Periodo
                </th>
                {breakdown.columns.map((column) => (
                  <th
                    key={column}
                    scope="col"
                    className="p-2 text-right font-medium"
                  >
                    {column}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {breakdown.rows.map((row) => (
                <tr key={row.periodId} className="border-b last:border-0">
                  <th
                    scope="row"
                    className="sticky left-0 z-10 w-36 min-w-36 max-w-36 break-words border-r bg-background p-2 text-left align-top"
                  >
                    <span className="block font-medium">{row.name}</span>
                    <span className="block text-xs font-normal text-muted-foreground">
                      {row.topDays}
                    </span>
                  </th>
                  {row.cells.map((cell) => (
                    <td
                      key={cell.weekday}
                      className="whitespace-nowrap p-2 text-right align-top tabular-nums"
                    >
                      {cell.highlighted ? (
                        <span className="inline-flex items-center gap-1 font-semibold">
                          {cell.amount}
                          <span className="sr-only">Mayor gasto</span>
                          <TrendingUp aria-hidden="true" className="h-3 w-3" />
                        </span>
                      ) : (
                        cell.amount
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {breakdown.footnote && (
          <p className="text-sm text-muted-foreground">{breakdown.footnote}</p>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}
