'use client';

import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import type { StreamCalendarField } from '@/lib/business-projections/draft';
import { formatPesos } from '@/lib/business-projections/number-format';
import type { PeriodAmounts } from '@/types/business-projections';

const PERIODS: Array<{ key: keyof PeriodAmounts; label: string }> = [
  { key: 'monthly', label: 'Mensual' },
  { key: 'weekly', label: 'Semanal' },
  { key: 'daily', label: 'Diario' },
  { key: 'hourly', label: 'Por hora' },
];

interface StreamRowProps {
  index: number;
  name: string;
  percentage: string;
  showPercentage: boolean;
  amounts: PeriodAmounts;
  nameError?: string;
  percentageError?: string;
  calendar: { daysPerWeek: string; hoursPerDay: string } | null;
  daysError?: string;
  hoursError?: string;
  canRemove: boolean;
  onNameChange: (name: string) => void;
  onPercentageChange: (text: string) => void;
  onOwnCalendarToggle: (enabled: boolean) => void;
  onCalendarChange: (field: StreamCalendarField, text: string) => void;
  onRemove: () => void;
}

export function StreamRow({
  index,
  name,
  percentage,
  showPercentage,
  amounts,
  nameError,
  percentageError,
  calendar,
  daysError,
  hoursError,
  canRemove,
  onNameChange,
  onPercentageChange,
  onOwnCalendarToggle,
  onCalendarChange,
  onRemove,
}: StreamRowProps) {
  const id = `bp-stream-${index}`;
  return (
    <div data-testid={id} className="space-y-3 rounded-lg border p-4">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-[10rem] flex-1 space-y-2">
          <Label htmlFor={`${id}-name`}>Nombre del flujo {index + 1}</Label>
          <Input
            id={`${id}-name`}
            data-testid={`${id}-name`}
            value={name}
            aria-invalid={nameError ? true : undefined}
            aria-describedby={nameError ? `${id}-name-error` : undefined}
            onChange={(event) => onNameChange(event.target.value)}
          />
          {nameError ? (
            <p
              id={`${id}-name-error`}
              data-testid={`${id}-name-error`}
              className="text-sm text-destructive dark:text-red-400"
            >
              {nameError}
            </p>
          ) : null}
        </div>
        {showPercentage ? (
          <div className="w-28 space-y-2">
            <Label htmlFor={`${id}-pct`}>Porcentaje (%)</Label>
            <Input
              id={`${id}-pct`}
              data-testid={`${id}-pct`}
              inputMode="decimal"
              autoComplete="off"
              value={percentage}
              aria-invalid={percentageError ? true : undefined}
              aria-describedby={percentageError ? `${id}-pct-error` : undefined}
              onChange={(event) => onPercentageChange(event.target.value)}
            />
            {percentageError ? (
              <p
                id={`${id}-pct-error`}
                data-testid={`${id}-pct-error`}
                className="text-sm text-destructive dark:text-red-400"
              >
                {percentageError}
              </p>
            ) : null}
          </div>
        ) : null}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="mt-8"
          data-testid={`${id}-remove`}
          aria-label={`Quitar flujo ${index + 1}`}
          disabled={!canRemove}
          onClick={onRemove}
        >
          <Trash2 className="h-4 w-4" />
        </Button>
      </div>
      <div className="space-y-3">
        <div className="flex items-center gap-2">
          <Switch
            id={`${id}-own-calendar`}
            data-testid={`${id}-own-calendar`}
            checked={calendar !== null}
            onCheckedChange={onOwnCalendarToggle}
          />
          <Label htmlFor={`${id}-own-calendar`}>Calendario propio</Label>
        </div>
        {calendar ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {(
              [
                {
                  field: 'daysPerWeek',
                  suffix: 'days',
                  label: 'Días por semana del flujo',
                  error: daysError,
                },
                {
                  field: 'hoursPerDay',
                  suffix: 'hours',
                  label: 'Horas por día del flujo',
                  error: hoursError,
                },
              ] as const
            ).map(({ field, suffix, label, error }) => (
              <div key={field} className="space-y-2">
                <Label htmlFor={`${id}-${suffix}`}>{label}</Label>
                <Input
                  id={`${id}-${suffix}`}
                  data-testid={`${id}-${suffix}`}
                  inputMode="decimal"
                  autoComplete="off"
                  value={calendar[field]}
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? `${id}-${suffix}-error` : undefined}
                  onChange={(event) =>
                    onCalendarChange(field, event.target.value)
                  }
                />
                {error ? (
                  <p
                    id={`${id}-${suffix}-error`}
                    data-testid={`${id}-${suffix}-error`}
                    className="text-sm text-destructive dark:text-red-400"
                  >
                    {error}
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        ) : null}
      </div>
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {PERIODS.map(({ key, label }) => (
          <div key={key}>
            <dt className="text-sm text-muted-foreground">{label}</dt>
            <dd data-testid={`${id}-${key}`} className="font-medium">
              {amounts[key] === null ? '—' : formatPesos(amounts[key])}
            </dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
