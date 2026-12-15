'use client';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { CalendarField } from '@/lib/business-projections/draft';

interface CalendarFieldsProps {
  values: Record<CalendarField, string>;
  errors: Partial<Record<CalendarField, string>>;
  onChange: (field: CalendarField, text: string) => void;
}

const FIELDS: Array<{ field: CalendarField; testId: string; label: string }> = [
  { field: 'weeksPerMonth', testId: 'bp-weeks', label: 'Semanas por mes' },
  { field: 'daysPerWeek', testId: 'bp-days', label: 'Días por semana' },
  { field: 'hoursPerDay', testId: 'bp-hours', label: 'Horas por día' },
];

export function CalendarFields({
  values,
  errors,
  onChange,
}: CalendarFieldsProps) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      {FIELDS.map(({ field, testId, label }) => {
        const error = errors[field];
        return (
          <div key={field} className="space-y-2">
            <Label htmlFor={testId}>{label}</Label>
            <Input
              id={testId}
              data-testid={testId}
              inputMode="decimal"
              autoComplete="off"
              value={values[field]}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${testId}-error` : undefined}
              onChange={(event) => onChange(field, event.target.value)}
            />
            {error ? (
              <p
                id={`${testId}-error`}
                data-testid={`${testId}-error`}
                className="text-sm text-destructive dark:text-red-400"
              >
                {error}
              </p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
