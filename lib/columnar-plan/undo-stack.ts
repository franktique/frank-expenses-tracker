import {
  COLUMNAR_LIMITS,
  type MonthKey,
  type PaymentType,
} from '@/types/columnar-plan';

/** Un cambio de celda en centavos. */
export interface CellChangeRecord {
  rowId: string;
  monthKey: MonthKey;
  paymentType: PaymentType;
  before: number;
  after: number;
}

export interface UndoStep {
  label: string;
  changes: CellChangeRecord[];
}

export interface UndoStack {
  past: UndoStep[];
  future: UndoStep[];
}

export interface UndoApply {
  stack: UndoStack;
  /** Valores a escribir (null si no había nada que deshacer/rehacer). */
  apply:
    | {
        rowId: string;
        monthKey: MonthKey;
        paymentType: PaymentType;
        amount: number;
      }[]
    | null;
  step: UndoStep | null;
}

export const emptyUndoStack = (): UndoStack => ({ past: [], future: [] });

export function push(stack: UndoStack, step: UndoStep): UndoStack {
  if (step.changes.length === 0) return stack;
  const past = [...stack.past, step].slice(-COLUMNAR_LIMITS.UNDO_STEPS);
  return { past, future: [] };
}

export function undo(stack: UndoStack): UndoApply {
  const step = stack.past[stack.past.length - 1];
  if (!step) return { stack, apply: null, step: null };
  return {
    stack: { past: stack.past.slice(0, -1), future: [...stack.future, step] },
    apply: step.changes.map((c) => ({
      rowId: c.rowId,
      monthKey: c.monthKey,
      paymentType: c.paymentType,
      amount: c.before,
    })),
    step,
  };
}

export function redo(stack: UndoStack): UndoApply {
  const step = stack.future[stack.future.length - 1];
  if (!step) return { stack, apply: null, step: null };
  return {
    stack: { past: [...stack.past, step], future: stack.future.slice(0, -1) },
    apply: step.changes.map((c) => ({
      rowId: c.rowId,
      monthKey: c.monthKey,
      paymentType: c.paymentType,
      amount: c.after,
    })),
    step,
  };
}

/** Quita de los pasos lo que apunta a filas o meses que ya no existen (FR-021). */
export function pruneUndoStack(
  stack: UndoStack,
  existingRowIds: ReadonlySet<string>,
  months: { startMonthKey: MonthKey; monthCount: number }
): UndoStack {
  const end = months.startMonthKey + months.monthCount;
  const prune = (steps: UndoStep[]) =>
    steps
      .map((s) => ({
        ...s,
        changes: s.changes.filter(
          (c) =>
            existingRowIds.has(c.rowId) &&
            c.monthKey >= months.startMonthKey &&
            c.monthKey < end
        ),
      }))
      .filter((s) => s.changes.length > 0);
  return { past: prune(stack.past), future: prune(stack.future) };
}
