'use client';

import { Button } from '@/components/ui/button';

interface SaveBarProps {
  canSave: boolean;
  saving: boolean;
  /** Why the save button is disabled, one short reason each. */
  blockers: string[];
  error?: string | null;
  onSave: () => void;
}

export function SaveBar({
  canSave,
  saving,
  blockers,
  error,
  onSave,
}: SaveBarProps) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:gap-4">
      <Button
        type="button"
        data-testid="bp-save"
        disabled={!canSave || saving}
        onClick={onSave}
      >
        {saving ? 'Guardando…' : 'Guardar'}
      </Button>
      <div aria-live="polite" className="min-w-0 flex-1 text-sm">
        <ul
          data-testid="bp-save-blockers"
          aria-live="polite"
          className="space-y-1 text-muted-foreground"
        >
          {blockers.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
        {error ? (
          <p
            data-testid="bp-save-error"
            role="alert"
            className="text-destructive dark:text-red-400"
          >
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
