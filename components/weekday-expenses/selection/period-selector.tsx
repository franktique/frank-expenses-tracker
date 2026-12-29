'use client';

import { useId } from 'react';
import * as CheckboxPrimitive from '@radix-ui/react-checkbox';
import { Check, ChevronDown, Minus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import {
  groupByYear,
  setPeriod,
  setYear,
  summarizeSelection,
  yearState,
} from '@/lib/weekday-expenses/selection/rules';
import type { PeriodRef } from '@/types/weekday-expenses';

interface PeriodSelectorProps {
  periods: PeriodRef[];
  selectedIds: string[];
  activePeriodId: string | null;
  onChange: (ids: string[]) => void;
  onFollowActive: () => void;
}

// `outline` and `ghost` hover with white text on the accent colour.
const HOVER = 'hover:bg-muted hover:text-foreground';

export function PeriodSelector({
  periods,
  selectedIds,
  activePeriodId,
  onChange,
  onFollowActive,
}: PeriodSelectorProps) {
  const id = useId();
  const hasActive = periods.some((p) => p.id === activePeriodId);
  const action = (
    label: string,
    onClick: () => void,
    disabled: boolean = false
  ) => (
    <Button
      variant="outline"
      size="sm"
      className={HOVER}
      disabled={disabled}
      onClick={onClick}
    >
      {label}
    </Button>
  );

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline" className={`max-w-full ${HOVER}`}>
          <span className="truncate">
            {summarizeSelection(periods, selectedIds)}
          </span>
          <ChevronDown aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        lang="es"
        aria-label="Periodos"
        align="start"
        collisionPadding={16}
        className="max-h-[min(var(--radix-popover-content-available-height),28rem)] w-[calc(100vw-2rem)] overflow-y-auto sm:w-80"
      >
        <div className="flex flex-wrap gap-2">
          {action('Elegir todos', () => onChange(periods.map((p) => p.id)))}
          {action('Quitar todos', () => onChange([]))}
          {action('Solo el periodo activo', () => onFollowActive(), !hasActive)}
        </div>
        {groupByYear(periods).map(({ year, periods: yearPeriods }) => {
          const state = yearState(yearPeriods, selectedIds);
          const chosen = yearPeriods.filter((p) => selectedIds.includes(p.id));
          const yearId = `${id}-${year}`;

          return (
            <div key={year} className="mt-4">
              <div className="flex items-center gap-2 font-medium">
                <CheckboxPrimitive.Root
                  id={yearId}
                  aria-describedby={`${yearId}-count`}
                  checked={state === 'some' ? 'indeterminate' : state === 'all'}
                  onCheckedChange={(checked) =>
                    onChange(
                      setYear(selectedIds, yearPeriods, checked === true)
                    )
                  }
                  className="flex h-4 w-4 shrink-0 items-center justify-center rounded-sm border border-foreground ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 data-[state=checked]:bg-foreground data-[state=indeterminate]:bg-foreground data-[state=checked]:text-background data-[state=indeterminate]:text-background"
                >
                  <CheckboxPrimitive.Indicator>
                    {state === 'some' ? (
                      <Minus aria-hidden="true" className="h-3 w-3" />
                    ) : (
                      <Check aria-hidden="true" className="h-3 w-3" />
                    )}
                  </CheckboxPrimitive.Indicator>
                </CheckboxPrimitive.Root>
                <label htmlFor={yearId} className="flex-1 py-1">
                  {year}
                </label>
                <span
                  id={`${yearId}-count`}
                  className="text-sm font-normal text-muted-foreground"
                >
                  {chosen.length} de {yearPeriods.length}
                </span>
              </div>
              <ul className="ml-6">
                {yearPeriods.map((period) => (
                  <li key={period.id} className="flex items-center gap-2">
                    <Checkbox
                      id={`${id}-${period.id}`}
                      checked={selectedIds.includes(period.id)}
                      onCheckedChange={(checked) =>
                        onChange(
                          setPeriod(selectedIds, period.id, checked === true)
                        )
                      }
                    />
                    <label
                      htmlFor={`${id}-${period.id}`}
                      className="flex-1 py-1 text-sm"
                    >
                      {period.name}
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </PopoverContent>
    </Popover>
  );
}
