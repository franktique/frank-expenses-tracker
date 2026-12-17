'use client';

import { Plus } from 'lucide-react';
import { SplitModeToggle } from '@/components/business-projections/split-mode-toggle';
import { StreamRow } from '@/components/business-projections/stream-row';
import { Button } from '@/components/ui/button';
import { formatPesos } from '@/lib/business-projections/number-format';
import type {
  ProjectionDraft,
  StreamCalendarField,
} from '@/lib/business-projections/draft';
import type { ValidationResult } from '@/lib/business-projections/validate';
import {
  BUSINESS_PROJECTION_LIMITS,
  BUSINESS_PROJECTION_MESSAGES,
} from '@/types/business-projections';
import type { Breakdown, SplitMode } from '@/types/business-projections';

const TOTALS = [
  { key: 'monthly', label: 'Mensual' },
  { key: 'weekly', label: 'Semanal' },
  { key: 'daily', label: 'Diario' },
  { key: 'hourly', label: 'Por hora' },
] as const;

interface StreamsTableProps {
  draft: ProjectionDraft;
  breakdown: Breakdown;
  validation: ValidationResult;
  onSplitModeChange: (mode: SplitMode) => void;
  onAddStream: () => void;
  onRemoveStream: (index: number) => void;
  onRenameStream: (index: number, name: string) => void;
  onPercentageChange: (index: number, text: string) => void;
  onOwnCalendarToggle: (index: number, enabled: boolean) => void;
  onStreamCalendarChange: (
    index: number,
    field: StreamCalendarField,
    text: string
  ) => void;
}

export function StreamsTable({
  draft,
  breakdown,
  validation,
  onSplitModeChange,
  onAddStream,
  onRemoveStream,
  onRenameStream,
  onPercentageChange,
  onOwnCalendarToggle,
  onStreamCalendarChange,
}: StreamsTableProps) {
  const { fieldErrors, warnings, splitNotice } = validation;
  const count = draft.streams.length;
  const atMax = count >= BUSINESS_PROJECTION_LIMITS.STREAMS_MAX;
  const percentMode = draft.splitMode === 'percentage';
  const hasWarning = (code: string) => warnings.some((w) => w.code === code);

  return (
    <div className="space-y-4">
      <SplitModeToggle value={draft.splitMode} onChange={onSplitModeChange} />

      <div aria-live="polite" className="space-y-4">
        {splitNotice ? (
          <p
            data-testid="bp-split-incomplete"
            role="status"
            className="rounded-md border border-destructive/50 bg-destructive/10 p-3 text-sm text-destructive dark:text-red-400"
          >
            {splitNotice}
          </p>
        ) : null}
        {hasWarning('DUPLICATE_STREAM_NAME') ? (
          <p data-testid="bp-warning-duplicate-names" className="text-sm">
            Hay flujos con el mismo nombre
          </p>
        ) : null}
        {hasWarning('ZERO_PERCENT_STREAM') ? (
          <p data-testid="bp-warning-zero-pct" className="text-sm">
            Hay flujos con 0 %
          </p>
        ) : null}

        {draft.streams.map((stream, index) => (
          <StreamRow
            key={index}
            index={index}
            name={stream.name}
            percentage={stream.percentage}
            showPercentage={percentMode}
            amounts={breakdown.streams[index]}
            nameError={fieldErrors[`streams.${index}.name`]?.message}
            percentageError={
              fieldErrors[`streams.${index}.percentage`]?.message
            }
            calendar={stream.calendar}
            daysError={
              fieldErrors[`streams.${index}.calendar.daysPerWeek`]?.message
            }
            hoursError={
              fieldErrors[`streams.${index}.calendar.hoursPerDay`]?.message
            }
            onOwnCalendarToggle={(enabled) =>
              onOwnCalendarToggle(index, enabled)
            }
            onCalendarChange={(field, text) =>
              onStreamCalendarChange(index, field, text)
            }
            canRemove={count > BUSINESS_PROJECTION_LIMITS.STREAMS_MIN}
            onNameChange={(name) => onRenameStream(index, name)}
            onPercentageChange={(text) => onPercentageChange(index, text)}
            onRemove={() => onRemoveStream(index)}
          />
        ))}

        <div className="rounded-lg border bg-muted/40 p-4">
          <p className="mb-2 text-sm font-medium">Total</p>
          <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {TOTALS.map(({ key, label }) => {
              const amount = breakdown.totals[key];
              return (
                <div key={key}>
                  <dt className="text-sm text-muted-foreground">{label}</dt>
                  <dd
                    data-testid={`bp-totals-${key}`}
                    className="text-xl font-semibold"
                  >
                    {amount === null ? '—' : formatPesos(amount)}
                  </dd>
                </div>
              );
            })}
          </dl>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          data-testid="bp-add-stream"
          disabled={atMax}
          onClick={onAddStream}
        >
          <Plus className="mr-2 h-4 w-4" />
          Agregar flujo
        </Button>
        {atMax ? (
          <span className="text-sm text-muted-foreground">
            {BUSINESS_PROJECTION_MESSAGES.STREAMS_MAX}
          </span>
        ) : null}
      </div>
    </div>
  );
}
