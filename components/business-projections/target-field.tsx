'use client';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface TargetFieldProps {
  value: string;
  error?: string;
  onChange: (text: string) => void;
  onBlur: () => void;
}

export function TargetField({
  value,
  error,
  onChange,
  onBlur,
}: TargetFieldProps) {
  return (
    <div className="space-y-2">
      <Label htmlFor="bp-target">Meta mensual (COP)</Label>
      <Input
        id="bp-target"
        data-testid="bp-target"
        inputMode="numeric"
        autoComplete="off"
        placeholder="10.000.000"
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? 'bp-target-error' : undefined}
        onChange={(event) => onChange(event.target.value)}
        onBlur={onBlur}
      />
      {error ? (
        <p
          id="bp-target-error"
          data-testid="bp-target-error"
          className="text-sm text-destructive dark:text-red-400"
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
