'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CalendarPlus,
  DatabaseZap,
  Download,
  ListPlus,
  Redo2,
  Trash2,
  Undo2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { KeyboardShortcutsHelp } from './keyboard-shortcuts-help';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { centsToDecimalString } from '@/lib/columnar-plan/money';
import { formatMonthLabel } from '@/lib/columnar-plan/months';
import { parsePastedAmount } from '@/lib/columnar-plan/paste-parse';
import { CELL_ERROR_MESSAGES } from './columnar-cell';
import {
  COLUMNAR_LIMITS,
  type MonthKey,
  type PaymentView,
} from '@/types/columnar-plan';
import type { AutosaveStatus } from '@/hooks/use-columnar-autosave';

export const MONTH_LIMIT_MESSAGE = 'Un plan admite como máximo 120 meses.';

const SAVE_LABELS: Record<AutosaveStatus, string> = {
  idle: 'Guardado',
  saving: 'Guardando…',
  saved: 'Guardado',
  error: 'Error al guardar, reintentando…',
};

export interface ColumnarToolbarProps {
  name: string;
  initialBalanceCents: number;
  startMonthKey: MonthKey;
  monthCount: number;
  firstNegativeMonthKey: MonthKey | null;
  saveStatus: AutosaveStatus;
  /** El último guardado fue rechazado (400/404): no se reintenta. */
  saveRejected?: boolean;
  onSetInitialBalance: (cents: number) => void;
  onAddMonth: () => void;
  onPrependMonth: () => void;
  onAddYear: () => void;
  onDeleteMonth: (position: 'first' | 'last') => void;
  onJumpToMonth: (monthKey: MonthKey) => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onManageRows?: () => void;
  onPreload?: () => void;
  /** Exporta el plan a .xlsx; se oculta si no hay manejador. */
  onExport?: () => void;
  /** Casilla "Comparar con real"; se oculta si no hay manejador. */
  compareWithActual?: boolean;
  onToggleCompare?: (on: boolean) => void;
  compareLoading?: boolean;
  compareError?: string | null;
  /** Vista de pagos: Débito/Crédito por mes o solo el total. */
  paymentView?: PaymentView;
  onPaymentViewChange?: (view: PaymentView) => void;
  /** Deshabilita las acciones estructurales mientras hay una en curso. */
  busy?: boolean;
}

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

export function ColumnarToolbar({
  name,
  initialBalanceCents,
  startMonthKey,
  monthCount,
  firstNegativeMonthKey,
  saveStatus,
  saveRejected,
  onSetInitialBalance,
  onAddMonth,
  onPrependMonth,
  onAddYear,
  onDeleteMonth,
  onJumpToMonth,
  busy = false,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  onManageRows,
  onPreload,
  onExport,
  compareWithActual = false,
  onToggleCompare,
  paymentView = 'split',
  onPaymentViewChange,
  compareLoading = false,
  compareError,
}: ColumnarToolbarProps) {
  const [balanceText, setBalanceText] = useState(
    toBalanceText(initialBalanceCents)
  );
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<'first' | 'last' | null>(
    null
  );

  useEffect(() => {
    setBalanceText(toBalanceText(initialBalanceCents));
    setBalanceError(null);
  }, [initialBalanceCents]);

  const commitBalance = () => {
    const result = parseBalance(balanceText);
    if ('error' in result) {
      setBalanceError(result.error);
      return;
    }
    setBalanceError(null);
    if (result.cents !== initialBalanceCents) {
      onSetInitialBalance(result.cents);
    } else {
      setBalanceText(toBalanceText(result.cents));
    }
  };

  const atLimit = monthCount >= COLUMNAR_LIMITS.MAX_MONTHS;
  const yearBlocked = monthCount + 12 > COLUMNAR_LIMITS.MAX_MONTHS;
  const lastMonth = startMonthKey + monthCount - 1;
  const deletedMonth = confirmDelete === 'first' ? startMonthKey : lastMonth;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="text-xl font-semibold">{name}</h1>
        <label className="flex items-center gap-2 text-sm">
          <span>
            Saldo inicial (antes de {formatMonthLabel(startMonthKey)})
          </span>
          <Input
            aria-label="Saldo inicial"
            inputMode="decimal"
            className="h-8 w-40 text-right tabular-nums"
            value={balanceText}
            aria-invalid={balanceError ? true : undefined}
            onChange={(e) => {
              setBalanceText(e.target.value);
              setBalanceError(null);
            }}
            onBlur={commitBalance}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') {
                setBalanceText(toBalanceText(initialBalanceCents));
                setBalanceError(null);
              }
            }}
          />
        </label>
        {balanceError && (
          <span role="alert" className="text-xs text-destructive">
            {balanceError}
          </span>
        )}
        {firstNegativeMonthKey !== null && (
          <button
            type="button"
            data-testid="first-negative-indicator"
            onClick={() => onJumpToMonth(firstNegativeMonthKey)}
            className="inline-flex items-center gap-1 rounded-full border border-destructive/40 bg-destructive/10 px-3 py-1 text-xs font-medium text-destructive hover:bg-destructive/20"
          >
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
            Saldo negativo desde {formatMonthLabel(firstNegativeMonthKey)}
          </button>
        )}
        <span
          data-testid="save-status"
          aria-live="polite"
          className={
            saveStatus === 'error'
              ? 'ml-auto text-sm text-destructive'
              : 'ml-auto text-sm text-muted-foreground'
          }
        >
          {saveStatus === 'error' ? '' : '● '}
          {saveStatus === 'error' && saveRejected
            ? 'No se pudo guardar'
            : SAVE_LABELS[saveStatus]}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {onPaymentViewChange && (
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={paymentView}
            data-testid="payment-view-toggle"
            aria-label="Vista de pagos"
            onValueChange={(next) => {
              // Radix emite '' al volver a pulsar el activo: la vista no se apaga.
              if (next === 'split' || next === 'total') {
                onPaymentViewChange(next);
              }
            }}
          >
            <ToggleGroupItem
              value="split"
              aria-label="Débito/Crédito"
              aria-pressed={paymentView === 'split'}
            >
              Débito/Crédito
            </ToggleGroupItem>
            <ToggleGroupItem
              value="total"
              aria-label="Solo total"
              aria-pressed={paymentView === 'total'}
            >
              Solo total
            </ToggleGroupItem>
          </ToggleGroup>
        )}
        <KeyboardShortcutsHelp />
        {onUndo && (
          <Button
            variant="outline"
            size="sm"
            disabled={!canUndo}
            onClick={onUndo}
            title="Deshacer (Ctrl/Cmd+Z)"
          >
            <Undo2 className="mr-1 h-4 w-4" />
            Deshacer
          </Button>
        )}
        {onRedo && (
          <Button
            variant="outline"
            size="sm"
            disabled={!canRedo}
            onClick={onRedo}
            title="Rehacer (Ctrl/Cmd+Shift+Z)"
          >
            <Redo2 className="mr-1 h-4 w-4" />
            Rehacer
          </Button>
        )}
        {onManageRows && (
          <Button variant="outline" size="sm" onClick={onManageRows}>
            <ListPlus className="mr-1 h-4 w-4" />
            Gestionar filas
          </Button>
        )}
        {onToggleCompare && (
          <label className="flex cursor-pointer items-center gap-1.5 text-sm">
            <input
              type="checkbox"
              checked={compareWithActual}
              onChange={(e) => onToggleCompare(e.target.checked)}
              className="h-4 w-4 accent-primary"
            />
            Comparar con real
            {compareWithActual && compareLoading && (
              <span className="text-xs text-muted-foreground">Cargando…</span>
            )}
            {compareWithActual && compareError && (
              <span role="alert" className="text-xs text-destructive">
                {compareError}
              </span>
            )}
          </label>
        )}
        {onPreload && (
          <Button
            variant="outline"
            size="sm"
            disabled={busy}
            onClick={onPreload}
          >
            <DatabaseZap className="mr-1 h-4 w-4" />
            Precargar…
          </Button>
        )}
        {onExport && (
          <Button variant="outline" size="sm" onClick={onExport}>
            <Download className="mr-1 h-4 w-4" />
            Exportar Excel
          </Button>
        )}
        <Button
          variant="outline"
          size="sm"
          disabled={busy || atLimit}
          title={atLimit ? MONTH_LIMIT_MESSAGE : undefined}
          onClick={onPrependMonth}
        >
          <CalendarPlus className="mr-1 h-4 w-4" />
          Agregar mes anterior
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={busy || atLimit}
          title={atLimit ? MONTH_LIMIT_MESSAGE : undefined}
          onClick={onAddMonth}
        >
          <CalendarPlus className="mr-1 h-4 w-4" />
          Agregar mes
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={busy || yearBlocked}
          title={yearBlocked ? MONTH_LIMIT_MESSAGE : undefined}
          onClick={onAddYear}
        >
          <CalendarPlus className="mr-1 h-4 w-4" />
          Agregar año
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={busy || monthCount <= 1}
          onClick={() => setConfirmDelete('first')}
        >
          <Trash2 className="mr-1 h-4 w-4" />
          Eliminar primer mes
        </Button>
        <Button
          variant="ghost"
          size="sm"
          disabled={busy || monthCount <= 1}
          onClick={() => setConfirmDelete('last')}
        >
          <Trash2 className="mr-1 h-4 w-4" />
          Eliminar último mes
        </Button>
        {yearBlocked && (
          <span className="text-xs text-muted-foreground">
            {MONTH_LIMIT_MESSAGE}
          </span>
        )}
      </div>

      <AlertDialog
        open={confirmDelete !== null}
        onOpenChange={(open) => !open && setConfirmDelete(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Eliminar {formatMonthLabel(deletedMonth)}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirmDelete === 'first'
                ? `Se eliminará ${formatMonthLabel(deletedMonth)}. Los acumulados se recalcularán con el mismo Saldo inicial; el nuevo primer mes será ${formatMonthLabel(startMonthKey + 1)}. Esta acción no se puede deshacer.`
                : `Se eliminará ${formatMonthLabel(deletedMonth)}. Los acumulados se recalcularán con el mismo Saldo inicial. Esta acción no se puede deshacer.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (confirmDelete) onDeleteMonth(confirmDelete);
                setConfirmDelete(null);
              }}
            >
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
