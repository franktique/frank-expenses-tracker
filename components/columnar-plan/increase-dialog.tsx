'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  describeSlots,
  previewIncreaseFactors,
  type PaymentSlots,
} from '@/lib/columnar-plan/fill-actions';
import type { MonthKey } from '@/types/columnar-plan';
import { MonthSelect } from './month-select';

export const INCREASE_ERROR =
  'Ingresa un porcentaje entre −100 y +1000 (máx. 2 decimales)';

/** "5", "-10", "5,25" → puntos básicos; null si es inválido o fuera de rango. */
export function parsePercentToBasisPoints(text: string): number | null {
  const m = /^([+-])?(\d{1,4})(?:[.,](\d{1,2}))?$/.exec(
    text.trim().replace('−', '-')
  );
  if (!m) return null;
  const bp = Number(m[2]) * 100 + Number((m[3] ?? '').padEnd(2, '0') || 0);
  const signed = m[1] === '-' ? -bp : bp;
  return signed < -10000 || signed > 100000 ? null : signed;
}

export interface IncreaseDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rowName: string;
  monthKeys: readonly MonthKey[];
  defaultStartMonthKey: MonthKey;
  slots: PaymentSlots;
  onApply: (
    startMonthKey: MonthKey,
    basisPoints: number,
    repeatEvery12: boolean
  ) => void;
}

export function IncreaseDialog({
  open,
  onOpenChange,
  rowName,
  monthKeys,
  defaultStartMonthKey,
  slots,
  onApply,
}: IncreaseDialogProps) {
  const [start, setStart] = useState(String(defaultStartMonthKey));
  const [percent, setPercent] = useState('');
  const [repeat, setRepeat] = useState(false);

  useEffect(() => {
    if (open) {
      setStart(String(defaultStartMonthKey));
      setPercent('');
      setRepeat(false);
    }
  }, [open, defaultStartMonthKey]);

  const bp = parsePercentToBasisPoints(percent);
  const invalid = percent.trim() !== '' && bp === null;
  const lastMonthKey = monthKeys[monthKeys.length - 1];
  const preview = useMemo(
    () =>
      bp === null
        ? []
        : previewIncreaseFactors({
            startMonthKey: Number(start),
            lastMonthKey,
            basisPoints: bp,
            repeatEvery12: repeat,
          }),
    [bp, start, lastMonthKey, repeat]
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Incremento %</DialogTitle>
          <DialogDescription>
            Aplica el porcentaje a «{rowName}» desde el mes elegido hasta el
            final del plan. Redondea al peso.
          </DialogDescription>
          <p className="text-sm font-medium">
            Subcolumna: {describeSlots(slots)}
          </p>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1">
            <Label>Mes de inicio</Label>
            <MonthSelect
              label="Mes de inicio"
              value={start}
              monthKeys={monthKeys}
              onChange={setStart}
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="increase-percent">Porcentaje</Label>
            <Input
              id="increase-percent"
              inputMode="decimal"
              placeholder="5"
              value={percent}
              aria-invalid={invalid ? true : undefined}
              onChange={(e) => setPercent(e.target.value)}
            />
            {invalid && (
              <p role="alert" className="text-xs text-destructive">
                {INCREASE_ERROR}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            <Checkbox
              id="increase-repeat"
              checked={repeat}
              onCheckedChange={(v) => setRepeat(v === true)}
            />
            <Label htmlFor="increase-repeat">Repetir cada 12 meses</Label>
          </div>
          {preview.length > 0 && (
            <ul
              data-testid="increase-preview"
              className="rounded-md border bg-muted/40 p-2 text-sm"
            >
              {preview.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            disabled={bp === null}
            onClick={() => {
              if (bp === null) return;
              onApply(Number(start), bp, repeat);
              onOpenChange(false);
            }}
          >
            Aplicar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
