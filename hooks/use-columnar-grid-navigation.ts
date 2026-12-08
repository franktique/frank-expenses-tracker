'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type RefObject,
} from 'react';
import {
  parseClipboardBlock,
  planPaste,
} from '@/lib/columnar-plan/paste-parse';
import type { CellChangeRecord } from '@/lib/columnar-plan/undo-stack';
import { COLUMNAR_LIMITS, type MonthKey } from '@/types/columnar-plan';

export const DESKTOP_MIN_WIDTH = 768;

export type MoveDirection = 'up' | 'down' | 'left' | 'right';

export interface CellRef {
  rowId: string;
  monthKey: MonthKey;
}

export interface PasteResult {
  message: string;
  warning?: string;
}

interface Options {
  containerRef: RefObject<HTMLElement>;
  /** Filas visibles y editables, en orden de pantalla. */
  rowIds: readonly string[];
  /** Todas las filas (incluidas ocultas), en orden, para avisar saltos. */
  allRowIds: readonly string[];
  monthKeys: readonly MonthKey[];
  cells: ReadonlyMap<string, number>;
  onApplyChanges?: (label: string, changes: CellChangeRecord[]) => void;
  onUndo?: () => void;
  onRedo?: () => void;
}

const DIRS: Record<string, [number, number]> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
};

const MOVES: Record<MoveDirection, [number, number]> = {
  up: [-1, 0],
  down: [1, 0],
  left: [0, -1],
  right: [0, 1],
};

function cellFromTarget(target: EventTarget | null): CellRef | null {
  const td = (target as HTMLElement | null)?.closest?.('[data-cell]');
  const raw = td?.getAttribute('data-cell');
  if (!raw) return null;
  const idx = raw.lastIndexOf(':');
  const monthKey = Number(raw.slice(idx + 1));
  return Number.isFinite(monthKey)
    ? { rowId: raw.slice(0, idx), monthKey }
    : null;
}

const isInput = (t: EventTarget | null) =>
  t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement;

/**
 * Selección, rango y atajos de teclado de la grilla (contracts/ui.md,
 * "Teclado"). Solo escritorio (≥ 768 px); en móvil no hay rangos, pegado de
 * bloques ni atajos.
 */
export function useColumnarGridNavigation({
  containerRef,
  rowIds,
  allRowIds,
  monthKeys,
  cells,
  onApplyChanges,
  onUndo,
  onRedo,
}: Options) {
  const [enabled, setEnabled] = useState(true);
  const [anchor, setAnchor] = useState<CellRef | null>(null);
  const [focus, setFocus] = useState<CellRef | null>(null);
  const [pasteResult, setPasteResult] = useState<PasteResult | null>(null);
  const extendingRef = useRef(false);

  useEffect(() => {
    const update = () => setEnabled(window.innerWidth >= DESKTOP_MIN_WIDTH);
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  const position = useCallback(
    (ref: CellRef) => ({
      r: rowIds.indexOf(ref.rowId),
      c: monthKeys.indexOf(ref.monthKey),
    }),
    [rowIds, monthKeys]
  );

  const focusCell = useCallback(
    (ref: CellRef) => {
      containerRef.current
        ?.querySelector<HTMLElement>(
          `[data-cell="${ref.rowId}:${ref.monthKey}"]`
        )
        ?.focus();
    },
    [containerRef]
  );

  const neighbor = useCallback(
    (from: CellRef, dir: MoveDirection | string): CellRef | null => {
      const delta = DIRS[dir] ?? MOVES[dir as MoveDirection];
      const { r, c } = position(from);
      if (!delta || r < 0 || c < 0) return null;
      const nr = rowIds[r + delta[0]];
      const nc = monthKeys[c + delta[1]];
      return nr === undefined || nc === undefined
        ? null
        : { rowId: nr, monthKey: nc };
    },
    [position, rowIds, monthKeys]
  );

  /** Mueve el foco tras confirmar una edición (Enter / Tab). */
  const move = useCallback(
    (rowId: string, monthKey: MonthKey, dir: MoveDirection) => {
      const next = neighbor({ rowId, monthKey }, dir);
      if (next) focusCell(next);
    },
    [neighbor, focusCell]
  );

  const range = useMemo(() => {
    if (!anchor || !focus) return null;
    const a = position(anchor);
    const f = position(focus);
    if (a.r < 0 || a.c < 0 || f.r < 0 || f.c < 0) return null;
    return {
      r0: Math.min(a.r, f.r),
      r1: Math.max(a.r, f.r),
      c0: Math.min(a.c, f.c),
      c1: Math.max(a.c, f.c),
    };
  }, [anchor, focus, position]);

  /** Columnas [desde, hasta] seleccionadas en la fila, o null. */
  const rangeFor = useCallback(
    (rowId: string): [MonthKey, MonthKey] | null => {
      if (!range || (range.r0 === range.r1 && range.c0 === range.c1))
        return null;
      const r = rowIds.indexOf(rowId);
      if (r < range.r0 || r > range.r1) return null;
      return [monthKeys[range.c0], monthKeys[range.c1]];
    },
    [range, rowIds, monthKeys]
  );

  const selectedCells = useCallback((): CellRef[] => {
    if (!range) return anchor ? [anchor] : [];
    const out: CellRef[] = [];
    for (let r = range.r0; r <= range.r1; r++) {
      for (let c = range.c0; c <= range.c1; c++) {
        out.push({ rowId: rowIds[r], monthKey: monthKeys[c] });
      }
    }
    return out;
  }, [range, anchor, rowIds, monthKeys]);

  const onFocus = useCallback(
    (e: FocusEvent) => {
      if (!enabled) return;
      const ref = cellFromTarget(e.target);
      if (!ref) return;
      if (extendingRef.current) {
        setFocus(ref);
      } else {
        setAnchor(ref);
        setFocus(ref);
      }
    },
    [enabled]
  );

  const onMouseDown = useCallback(
    (e: MouseEvent) => {
      if (!enabled || !e.shiftKey || isInput(e.target)) return;
      const ref = cellFromTarget(e.target);
      if (!ref || !anchor) return;
      e.preventDefault();
      setFocus(ref);
    },
    [enabled, anchor]
  );

  const onKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (!enabled || isInput(e.target)) return;
      const ref = cellFromTarget(e.target);
      if (!ref) return;
      const mod = e.ctrlKey || e.metaKey;

      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) onRedo?.();
        else onUndo?.();
        return;
      }
      if (e.key === 'Tab' && !mod && !e.altKey) {
        const next = neighbor(focus ?? ref, e.shiftKey ? 'left' : 'right');
        // En los bordes se deja el Tab nativo para poder salir de la grilla.
        if (!next) return;
        e.preventDefault();
        focusCell(next);
        return;
      }
      if (e.key in DIRS) {
        const next = neighbor(focus ?? ref, e.key);
        e.preventDefault();
        if (!next) return;
        if (e.shiftKey) {
          extendingRef.current = true;
          focusCell(next);
          extendingRef.current = false;
        } else {
          focusCell(next);
        }
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        const changes = selectedCells().flatMap((c) => {
          const before = cells.get(`${c.rowId}:${c.monthKey}`) ?? 0;
          return before === 0
            ? []
            : [{ rowId: c.rowId, monthKey: c.monthKey, before, after: 0 }];
        });
        if (changes.length > 0) onApplyChanges?.('Borrar celdas', changes);
      }
    },
    [
      enabled,
      focus,
      neighbor,
      focusCell,
      selectedCells,
      cells,
      onApplyChanges,
      onUndo,
      onRedo,
    ]
  );

  // Ctrl/Cmd+Z con el foco en cualquier parte de la página (FR-021). Los
  // inputs y diálogos conservan su propio deshacer; la grilla ya lo maneja
  // (defaultPrevented) para no ejecutarlo dos veces.
  useEffect(() => {
    if (!enabled) return;
    const handler = (e: globalThis.KeyboardEvent) => {
      if (e.defaultPrevented || !(e.ctrlKey || e.metaKey)) return;
      if (e.key.toLowerCase() !== 'z') return;
      const t = e.target as HTMLElement | null;
      if (
        t?.isContentEditable ||
        t instanceof HTMLInputElement ||
        t instanceof HTMLTextAreaElement ||
        t?.closest?.('[role="dialog"], [role="alertdialog"]')
      )
        return;
      e.preventDefault();
      if (e.shiftKey) onRedo?.();
      else onUndo?.();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [enabled, onUndo, onRedo]);

  const onPaste = useCallback(
    (e: ClipboardEvent) => {
      if (!enabled || isInput(e.target)) return;
      const ref = cellFromTarget(e.target);
      if (!ref) return;
      e.preventDefault();
      const text = e.clipboardData?.getData('text') ?? '';
      const block = parseClipboardBlock(text);
      if (!block.ok) {
        setPasteResult({
          message: `El bloque supera el máximo de ${COLUMNAR_LIMITS.MAX_PASTE_ROWS} filas × ${COLUMNAR_LIMITS.MAX_PASTE_COLS} columnas.`,
        });
        return;
      }
      const from = range
        ? { rowId: rowIds[range.r0], monthKey: monthKeys[range.c0] }
        : ref;
      const plan = planPaste(block.rows, from, rowIds, monthKeys, {
        cells,
        allRowIds,
      });
      if (plan.changes.length > 0)
        onApplyChanges?.('Pegar bloque', plan.changes);
      setPasteResult({
        message: `${plan.pasted} celdas pegadas, ${plan.skipped} omitidas`,
        warning: plan.skippedHiddenOrCollapsed
          ? 'Se saltaron filas ocultas o colapsadas'
          : undefined,
      });
    },
    [enabled, range, rowIds, monthKeys, cells, allRowIds, onApplyChanges]
  );

  return {
    enabled,
    move,
    rangeFor,
    selected: focus,
    pasteResult,
    dismissPasteResult: () => setPasteResult(null),
    tableProps: { onFocus, onKeyDown, onMouseDown, onPaste },
  };
}
