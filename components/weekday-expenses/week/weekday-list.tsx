'use client';

import { useId } from 'react';
import { TrendingUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { WeekdayRow } from '@/lib/weekday-expenses/week/view-model';
import { cn } from '@/lib/utils';

interface WeekdayListProps {
  days: WeekdayRow[];
  onSelect: (day: WeekdayRow) => void;
}

export function WeekdayList({ days, onSelect }: WeekdayListProps) {
  const id = useId();

  return (
    <ul className="space-y-2">
      {days.map((day) => {
        const lineId = `${id}-${day.weekday}`;
        return (
          <li key={day.weekday}>
            <Button
              type="button"
              variant="outline"
              aria-label={day.accessibleName}
              aria-describedby={day.largestLine ? lineId : undefined}
              className={cn(
                'h-auto w-full flex-col items-stretch gap-1 whitespace-normal p-3 text-left font-normal hover:bg-muted hover:text-foreground',
                day.highlighted && 'border-2 border-foreground'
              )}
              // Safari does not focus a button on a mouse click, and the focus
              // has to come back here when the detail closes.
              onClick={(event) => {
                event.currentTarget.focus();
                onSelect(day);
              }}
            >
              <span className="flex flex-wrap items-center justify-between gap-x-3">
                <span className="flex flex-wrap items-center gap-x-2">
                  <span className="font-medium">{day.name}</span>
                  {day.highlighted && (
                    <span className="flex items-center gap-1 text-xs font-semibold">
                      <TrendingUp aria-hidden="true" />
                      Mayor gasto
                    </span>
                  )}
                </span>
                <span className="ml-auto flex flex-wrap items-baseline justify-end gap-x-2">
                  <span className="font-semibold tabular-nums">
                    {day.amount}
                  </span>
                  {day.secondary && (
                    <span className="text-xs text-muted-foreground">
                      {day.secondary}
                    </span>
                  )}
                </span>
              </span>
              <span
                aria-hidden="true"
                className="block h-2 overflow-hidden rounded-full bg-muted"
              >
                <span
                  data-testid="weekday-bar"
                  className="block h-full rounded-full bg-primary"
                  style={{
                    width: `${Number((day.barRatio * 100).toFixed(2))}%`,
                  }}
                />
              </span>
              {day.largestLine && (
                <span
                  id={lineId}
                  className="block break-words text-xs text-muted-foreground"
                >
                  {day.largestLine}
                </span>
              )}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
