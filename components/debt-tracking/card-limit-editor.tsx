'use client';

import { useState } from 'react';
import { Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { formatPesos } from '@/lib/card-statements/format';
import { parseLimitInput } from '@/lib/debt-tracking/card-limit';

interface CardLimitEditorProps {
  cardId: string;
  limit: number | null;
  onSaved: (limit: number | null) => void;
}

const thousands = (value: number) =>
  String(value).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export function CardLimitEditor({
  cardId,
  limit,
  onSaved,
}: CardLimitEditorProps) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function open() {
    setText(limit ? thousands(limit) : '');
    setError(null);
    setEditing(true);
  }

  function cancel() {
    setEditing(false);
    setError(null);
  }

  async function save() {
    const parsed = parseLimitInput(text);
    if (!parsed.ok) {
      setError(parsed.error);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/credit-cards/${cardId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ credit_limit: parsed.value }),
      });
      if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        setError(body.error ?? 'No se pudo guardar el cupo');
        return;
      }
      setEditing(false);
      onSaved(parsed.value);
    } catch {
      setError('No se pudo guardar el cupo');
    } finally {
      setSaving(false);
    }
  }

  if (!editing) {
    return (
      <div className="flex flex-wrap items-center gap-1 text-sm">
        {limit ? (
          <>
            <span className="font-medium">Cupo total {formatPesos(limit)}</span>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0"
              aria-label="Editar cupo"
              onClick={open}
            >
              <Pencil className="h-3.5 w-3.5" />
            </Button>
          </>
        ) : (
          <>
            <span className="text-muted-foreground">Sin cupo registrado ·</span>
            <Button
              variant="link"
              size="sm"
              className="h-8 px-1"
              onClick={open}
            >
              Registrar cupo
            </Button>
          </>
        )}
      </div>
    );
  }

  const errorId = `limit-error-${cardId}`;
  return (
    <div className="space-y-1">
      <Label htmlFor={`limit-${cardId}`} className="text-xs">
        Cupo total
      </Label>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          id={`limit-${cardId}`}
          inputMode="numeric"
          className="h-10 w-40"
          value={text}
          disabled={saving}
          autoFocus
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              void save();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              cancel();
            }
          }}
        />
        <Button
          size="sm"
          className="h-10"
          disabled={saving}
          onClick={() => void save()}
        >
          Guardar
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="h-10"
          disabled={saving}
          onClick={cancel}
        >
          Cancelar
        </Button>
      </div>
      {error && (
        <p id={errorId} role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
