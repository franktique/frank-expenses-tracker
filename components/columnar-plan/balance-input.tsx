'use client';

import { useEffect, useState } from 'react';
import { Input } from '@/components/ui/input';
import { centsToDecimalString } from '@/lib/columnar-plan/money';
import { parsePastedAmount } from '@/lib/columnar-plan/paste-parse';
import { CELL_ERROR_MESSAGES } from './columnar-cell';

function toBalanceText(cents: number): string {
  return centsToDecimalString(cents).replace('.', ',');
}

/** Como el pegado, pero el saldo inicial admite signo negativo. */
function parseBalance(text: string): { cents: number } | { error: string } {
  const trimmed = text.trim();
  const negative = trimmed.startsWith('-');
  const parsed = parsePastedAmount(negative ? trimmed.slice(1) : trimmed);
  if ('empty' in parsed) return { cents: 0 };
  if (!parsed.ok) {
    return {
      error:
        parsed.reason === 'negative'
          ? CELL_ERROR_MESSAGES.invalid
          : CELL_ERROR_MESSAGES[parsed.reason],
    };
  }
  return { cents: negative ? -parsed.cents : parsed.cents };
}

/** Casilla de saldo: guarda al salir o con Enter; Escape descarta. */
export function BalanceInput({
  label,
  ariaLabel,
  cents,
  onCommit,
}: {
  label: string;
  ariaLabel: string;
  cents: number;
  onCommit: (cents: number) => void;
}) {
  const [text, setText] = useState(toBalanceText(cents));
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setText(toBalanceText(cents));
    setError(null);
  };

  useEffect(() => {
    setText(toBalanceText(cents));
    setError(null);
  }, [cents]);

  const commit = () => {
    const result = parseBalance(text);
    if ('error' in result) {
      setError(result.error);
      return;
    }
    setError(null);
    if (result.cents !== cents) onCommit(result.cents);
    else setText(toBalanceText(result.cents));
  };

  return (
    <>
      <label className="flex items-center gap-2 text-sm">
        <span>{label}</span>
        <Input
          aria-label={ariaLabel}
          inputMode="decimal"
          className="h-8 w-40 text-right tabular-nums"
          value={text}
          aria-invalid={error ? true : undefined}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') reset();
          }}
        />
      </label>
      {error && (
        <span role="alert" className="text-xs text-destructive">
          {error}
        </span>
      )}
    </>
  );
}
