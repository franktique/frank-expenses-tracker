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
import { canDuplicateToNext } from '@/lib/columnar-plan/fill-actions';
import type { MonthKey } from '@/types/columnar-plan';
import { MONTH_LIMIT_MESSAGE } from './columnar-toolbar';
import { MonthSelect } from './month-select';

const NEW_MONTH = 'new';

export interface DuplicateMonthDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  monthKeys: readonly MonthKey[];
  defaultSourceMonthKey: MonthKey;
  onApply: (sourceMonthKey: MonthKey, target: MonthKey | 'next') => void;
}

export function DuplicateMonthDialog({
  open,
  onOpenChange,
  monthKeys,
  defaultSourceMonthKey,
  onApply,
}: DuplicateMonthDialogProps) {
  const canAdd = canDuplicateToNext(monthKeys.length);
  const [source, setSource] = useState(String(defaultSourceMonthKey));
  const [target, setTarget] = useState(NEW_MONTH);

  useEffect(() => {
    if (open) {
      setSource(String(defaultSourceMonthKey));
      setTarget(canAdd ? NEW_MONTH : '');
    }
  }, [open, defaultSourceMonthKey, canAdd]);

  const sameMonth = target === source;
  const disabled = target === '' || sameMonth;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Duplicar mes</DialogTitle>
          <DialogDescription>
            Copia los valores de todas las filas, incluidas las ocultas, al mes
            de destino.
          </DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1">
            <Label>Mes de origen</Label>
            <MonthSelect
              label="Mes de origen"
              value={source}
              monthKeys={monthKeys}
              onChange={setSource}
            />
          </div>
          <div className="space-y-1">
            <Label>Destino</Label>
            <MonthSelect
              label="Destino"
              value={target}
              monthKeys={monthKeys}
              onChange={setTarget}
              extraOptions={[
                {
                  value: NEW_MONTH,
                  label: 'Nuevo mes al final',
                  disabled: !canAdd,
                },
              ]}
            />
          </div>
        </div>
        {!canAdd && (
          <p className="text-xs text-muted-foreground">{MONTH_LIMIT_MESSAGE}</p>
        )}
        {sameMonth && (
          <p role="alert" className="text-xs text-destructive">
            El destino debe ser distinto del origen.
          </p>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            disabled={disabled}
            onClick={() => {
              onApply(
                Number(source),
                target === NEW_MONTH ? 'next' : Number(target)
              );
              onOpenChange(false);
            }}
          >
            Duplicar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
