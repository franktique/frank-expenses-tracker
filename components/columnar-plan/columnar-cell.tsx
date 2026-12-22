'use client';

import { memo, useRef, useState, type PointerEvent } from 'react';
import { cn } from '@/lib/utils';
import { centsToDecimalString, formatCop } from '@/lib/columnar-plan/money';
import type { MoveDirection } from '@/hooks/use-columnar-grid-navigation';
import { parsePastedAmount } from '@/lib/columnar-plan/paste-parse';
import type { ActualCell } from '@/lib/columnar-plan/compare';
import { FillHandle } from './fill-handle';
import {
  domCellId,
  type CellSlot,
  type PaymentType,
} from '@/lib/columnar-plan/cell-key';

export const ACTUAL_SPENT_TOOLTIP =
  'Excluye pendientes y transferencias entre fondos';

export const READ_ONLY_TOTAL_TITLE = 'Cambia a Débito/Crédito para editar';

/** Texto del tooltip y del `aria-label` de las celdas de gasto. */
export const breakdownLabel = (debit: number, credit: number) =>
  `Débito ${formatCop(debit)} · Crédito ${formatCop(credit)} · Total ${formatCop(debit + credit)}`;

export const CELL_ERROR_MESSAGES = {
  invalid: 'Ingresa un número válido',
  negative: 'No se permiten valores negativos',
  decimals: 'Máximo 2 decimales',
  max: 'Máximo 999.999.999.999',
} as const;

export interface ColumnarCellProps {
  rowId: string;
  monthKey: number;
  /** Subcolumna que pinta la celda (`total` = débito + crédito del mes). */
  slot: CellSlot;
  /** Tipo de pago que escribe la celda al confirmar (Débito en `total`). */
  paymentType: PaymentType;
  /** Valor mostrado en centavos (0 si está vacía). */
  cents: number;
  /** Desglose de una fila de gasto; alimenta el tooltip y el `aria-label`. */
  breakdown?: { debit: number; credit: number };
  /** Celda enfocable pero no editable (total de una fila de gasto). */
  readOnly?: boolean;
  /** Acepta montos negativos (retiros de ahorro). */
  allowNegative?: boolean;
  /** Columnas del `td` (ingresos y ahorros ocupan Débito y Crédito). */
  colSpan?: number;
  pending: boolean;
  /** Último guardado rechazado por el servidor (400/404). */
  saveError?: boolean;
  /** Valores reales de solo lectura ("Comparar con real"); ausente = solo simulado. */
  actual?: ActualCell;
  /** Columnas del rango seleccionado que cubre esta celda. */
  selected?: boolean;
  /** La columna del mes está seleccionada desde el encabezado. */
  monthSelected?: boolean;
  /** La celda está dentro del rango destino de un relleno en curso. */
  fillTarget?: boolean;
  /** Aloja el tirador de relleno (esquina inferior derecha de la selección). */
  showFillHandle?: boolean;
  onFillStart?: (e: PointerEvent<HTMLElement>) => void;
  /** Mueve el foco tras confirmar (Enter / Tab). */
  onMove?: (
    rowId: string,
    monthKey: number,
    dir: MoveDirection,
    slot: CellSlot
  ) => void;
  onCommit: (
    rowId: string,
    monthKey: number,
    paymentType: PaymentType,
    cents: number
  ) => void;
}

function toEditText(cents: number): string {
  return cents === 0 ? '' : centsToDecimalString(cents).replace('.', ',');
}

function ColumnarCellImpl({
  rowId,
  monthKey,
  slot,
  paymentType,
  cents,
  breakdown,
  readOnly,
  allowNegative,
  colSpan,
  pending,
  saveError,
  actual,
  selected,
  monthSelected,
  fillTarget,
  showFillHandle,
  onFillStart,
  onMove,
  onCommit,
}: ColumnarCellProps) {
  const tdRef = useRef<HTMLTableCellElement>(null);
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  // Evita que el blur posterior a Esc / Enter vuelva a confirmar.
  const doneRef = useRef(false);
  // Entrar con un dígito deja el cursor al final; Enter/F2/clic seleccionan todo.
  const selectAllRef = useRef(true);

  const start = (initial?: string) => {
    if (readOnly) return;
    doneRef.current = false;
    selectAllRef.current = initial === undefined;
    setText(initial ?? toEditText(cents));
    setError(null);
    setEditing(true);
  };

  const cancel = (refocus = false) => {
    doneRef.current = true;
    setEditing(false);
    setError(null);
    if (refocus) tdRef.current?.focus();
  };

  /** Devuelve false si el texto no es válido (queda en edición con error). */
  const commit = (): boolean => {
    const parsed = parsePastedAmount(text, { allowNegative });
    let next: number;
    if ('empty' in parsed) {
      next = 0;
    } else if (parsed.ok) {
      next = parsed.cents;
    } else {
      setError(CELL_ERROR_MESSAGES[parsed.reason]);
      return false;
    }
    doneRef.current = true;
    setEditing(false);
    setError(null);
    if (next !== cents) onCommit(rowId, monthKey, paymentType, next);
    return true;
  };

  return (
    <td
      ref={tdRef}
      role="gridcell"
      colSpan={colSpan}
      data-cell={domCellId(rowId, monthKey, slot)}
      data-col-month={monthKey}
      aria-readonly={readOnly ? true : undefined}
      aria-label={
        breakdown
          ? breakdownLabel(breakdown.debit, breakdown.credit)
          : undefined
      }
      data-pending={pending ? 'true' : undefined}
      data-selected={selected ? 'true' : undefined}
      data-month-selected={monthSelected ? 'true' : undefined}
      data-fill-target={fillTarget ? 'true' : undefined}
      data-save-error={saveError ? 'true' : undefined}
      title={
        saveError
          ? 'No se pudo guardar este valor'
          : pending
            ? 'No guardado'
            : readOnly
              ? READ_ONLY_TOTAL_TITLE
              : breakdown
                ? breakdownLabel(breakdown.debit, breakdown.credit)
                : undefined
      }
      tabIndex={editing ? -1 : 0}
      onClick={() => !editing && start()}
      onKeyDown={(e) => {
        if (editing) return;
        if (e.key === 'Enter' || e.key === 'F2') {
          e.preventDefault();
          start();
        } else if (
          (/^[0-9]$/.test(e.key) || (allowNegative && e.key === '-')) &&
          !e.ctrlKey &&
          !e.metaKey
        ) {
          e.preventDefault();
          start(e.key);
        }
      }}
      className={cn(
        showFillHandle && 'relative',
        'h-9 min-w-[7rem] border-b border-r p-0 text-right align-middle text-sm tabular-nums',
        readOnly ? 'cursor-default bg-muted/30' : 'cursor-cell',
        pending && 'border border-dashed border-amber-500',
        saveError && 'border border-destructive bg-destructive/10',
        (selected || monthSelected) && 'bg-primary/10',
        fillTarget &&
          'outline-dashed outline-1 -outline-offset-1 outline-primary'
      )}
    >
      {editing ? (
        <div className="relative">
          <input
            autoFocus
            aria-label="Monto"
            aria-invalid={error ? true : undefined}
            // El teclado numérico de iOS no tiene el signo menos.
            inputMode={allowNegative ? 'text' : 'decimal'}
            value={text}
            onFocus={(e) => {
              const input = e.currentTarget;
              if (selectAllRef.current) input.select();
              else
                input.setSelectionRange(input.value.length, input.value.length);
            }}
            onChange={(e) => {
              setText(e.target.value);
              setError(null);
            }}
            onBlur={() => {
              if (doneRef.current) return;
              if (!commit()) cancel();
            }}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Escape') {
                e.preventDefault();
                cancel(true);
              } else if (e.key === 'Enter' || e.key === 'Tab') {
                e.preventDefault();
                if (!commit()) return;
                const dir: MoveDirection =
                  e.key === 'Enter'
                    ? e.shiftKey
                      ? 'up'
                      : 'down'
                    : e.shiftKey
                      ? 'left'
                      : 'right';
                if (onMove) onMove(rowId, monthKey, dir, slot);
                else tdRef.current?.focus();
              }
            }}
            className={cn(
              'h-9 w-full bg-background px-2 text-right outline-none ring-2 ring-inset ring-primary',
              error && 'ring-destructive'
            )}
          />
          {error && (
            <span
              role="alert"
              className="absolute right-0 top-full z-40 whitespace-nowrap rounded bg-destructive px-2 py-0.5 text-xs text-destructive-foreground shadow"
            >
              {error}
            </span>
          )}
        </div>
      ) : (
        <>
          {showFillHandle && onFillStart && (
            <FillHandle onPointerDown={onFillStart} />
          )}
          <span
            className={cn(
              'block px-2 leading-9',
              cents < 0 && 'text-destructive'
            )}
          >
            {cents === 0 ? '' : formatCop(cents)}
          </span>
          {actual && (
            <div
              data-testid="actual-block"
              data-compare={domCellId(rowId, monthKey, slot)}
              className="space-y-0.5 border-t border-dashed bg-muted/30 px-2 py-0.5 text-[11px] leading-4 text-muted-foreground"
            >
              <div data-testid="actual-budget" className="flex justify-between">
                <span>Pres.</span>
                <span>{formatCop(actual.budget)}</span>
              </div>
              <div
                data-testid="actual-spent"
                title={ACTUAL_SPENT_TOOLTIP}
                className="flex justify-between"
              >
                <span>Gasto</span>
                <span>{formatCop(actual.spent)}</span>
              </div>
              <div
                data-testid="actual-diff"
                data-diff={
                  actual.diff > 0
                    ? 'positive'
                    : actual.diff < 0
                      ? 'negative'
                      : 'zero'
                }
                className={cn(
                  'flex justify-between rounded px-0.5 font-medium',
                  actual.diff > 0 && 'bg-amber-100 text-amber-900',
                  actual.diff < 0 && 'bg-emerald-100 text-emerald-900'
                )}
              >
                <span>Dif.</span>
                <span>{formatCop(actual.diff)}</span>
              </div>
            </div>
          )}
        </>
      )}
    </td>
  );
}

export const ColumnarCell = memo(ColumnarCellImpl);
