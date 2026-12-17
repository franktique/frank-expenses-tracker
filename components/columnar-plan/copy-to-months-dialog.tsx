'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { formatMonthLabel } from '@/lib/columnar-plan/months';
import {
  describeSlots,
  type PaymentSlots,
} from '@/lib/columnar-plan/fill-actions';
import type { MonthKey } from '@/types/columnar-plan';
import { MonthSelect } from './month-select';

export interface CopyToMonthsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rowName: string;
  monthKeys: readonly MonthKey[];
  sourceMonthKey: MonthKey;
  slots: PaymentSlots;
  onApply: (targetMonthKeys: MonthKey[]) => void;
}

export function CopyToMonthsDialog({
  open,
  onOpenChange,
  rowName,
  monthKeys,
  sourceMonthKey,
  slots,
  onApply,
}: CopyToMonthsDialogProps) {
  const [from, setFrom] = useState(String(monthKeys[0]));
  const [to, setTo] = useState(String(monthKeys[monthKeys.length - 1]));

  useEffect(() => {
    if (open) {
      setFrom(String(monthKeys[0]));
      setTo(String(monthKeys[monthKeys.length - 1]));
    }
  }, [open, monthKeys]);

  const targets = monthKeys.filter(
    (mk) => mk >= Number(from) && mk <= Number(to) && mk !== sourceMonthKey
  );
  const invalid = Number(from) > Number(to);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Copiar a los meses</DialogTitle>
          <DialogDescription>
            Copia el valor de «{rowName}» en {formatMonthLabel(sourceMonthKey)}{' '}
            solo a los meses del rango elegido.
          </DialogDescription>
          <p className="text-sm font-medium">
            Subcolumna: {describeSlots(slots)}
          </p>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label>Desde</Label>
            <MonthSelect
              label="Desde"
              value={from}
              monthKeys={monthKeys}
              onChange={setFrom}
            />
          </div>
          <div className="space-y-1">
            <Label>Hasta</Label>
            <MonthSelect
              label="Hasta"
              value={to}
              monthKeys={monthKeys}
              onChange={setTo}
            />
          </div>
        </div>
        {invalid && (
          <p role="alert" className="text-xs text-destructive">
            El mes inicial debe ser anterior o igual al final.
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            disabled={invalid || targets.length === 0}
            onClick={() => {
              onApply(targets);
              onOpenChange(false);
            }}
          >
            Aplicar a {targets.length} meses
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
