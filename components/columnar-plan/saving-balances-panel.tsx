'use client';

import { ChevronDown, ChevronRight } from 'lucide-react';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { balanceToCents, formatCop } from '@/lib/columnar-plan/money';
import { formatMonthLabel } from '@/lib/columnar-plan/months';
import { displayRows } from '@/lib/columnar-plan/row-order';
import type { ColumnarRow, MonthKey } from '@/types/columnar-plan';
import { BalanceInput } from './balance-input';

/**
 * Lo ya ahorrado antes del primer mes, por fila de Ahorros. Omite las filas
 * ocultas porque tampoco suman en los totales.
 */
export function SavingBalancesPanel({
  rows,
  startMonthKey,
  open,
  onOpenChange,
  onSetBalance,
}: {
  rows: ColumnarRow[];
  startMonthKey: MonthKey;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSetBalance: (rowId: string, cents: number) => void;
}) {
  const savings = displayRows(rows, [], 'saving').filter((r) => !r.isHidden);
  const total = savings.reduce(
    (sum, r) => sum + BigInt(balanceToCents(r.initialBalance)),
    BigInt(0)
  );
  const Chevron = open ? ChevronDown : ChevronRight;

  return (
    <Collapsible
      open={open}
      onOpenChange={onOpenChange}
      className="rounded-md border"
    >
      <CollapsibleTrigger className="flex w-full items-center gap-2 px-3 py-2 text-left text-sm">
        <Chevron className="h-4 w-4 shrink-0" aria-hidden />
        <span>
          Saldos iniciales de ahorros (antes de{' '}
          {formatMonthLabel(startMonthKey)})
        </span>
        <span
          data-testid="saving-balances-total"
          className="ml-auto font-medium tabular-nums"
        >
          {formatCop(total)}
        </span>
      </CollapsibleTrigger>
      <CollapsibleContent className="space-y-2 border-t px-3 py-2">
        <p className="text-xs text-muted-foreground">
          Lo que ya tenías ahorrado. Suma al Ahorro acumulado desde el primer
          mes y no se descuenta del Neto.
        </p>
        {savings.length === 0 ? (
          <p className="text-sm">
            Agrega una fila de Ahorros en «Gestionar filas» para ponerle saldo
            inicial.
          </p>
        ) : (
          <div className="flex flex-wrap gap-x-6 gap-y-2">
            {savings.map((row) => (
              <div key={row.id} className="flex items-center gap-2">
                <BalanceInput
                  label={row.name}
                  ariaLabel={`Saldo inicial de ${row.name}`}
                  cents={balanceToCents(row.initialBalance)}
                  onCommit={(cents) => onSetBalance(row.id, cents)}
                />
              </div>
            ))}
          </div>
        )}
      </CollapsibleContent>
    </Collapsible>
  );
}
