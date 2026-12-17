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
import {
  cellKey,
  domCellId,
  parseCellKey,
  type CellSlot,
} from '@/lib/columnar-plan/cell-key';
import {
  buildPositions,
  type GridPosition,
  resolveCell,
  stepHorizontal,
} from '@/lib/columnar-plan/grid-positions';
import {
  describeFillResult,
  FILL_UNDO_LABEL,
  fillSourcesFromSelection,
  fillToEnd,
  lastSelectedMonthKey,
  planFill,
  resolveDropMonth,
  type DropTarget,
  type FillPlan,
  type FillSource,
  type PlanFillParams,
} from '@/lib/columnar-plan/fill-actions';
import type { FillPreview } from '@/components/columnar-plan/columnar-row';
import type { CellChangeRecord } from '@/lib/columnar-plan/undo-stack';
import {
  COLUMNAR_LIMITS,
  type ColumnarRow,
  type MonthKey,
  type PaymentView,
} from '@/types/columnar-plan';

export const DESKTOP_MIN_WIDTH = 768;

export type MoveDirection = 'up' | 'down' | 'left' | 'right';

export interface CellRef {
  rowId: string;
  monthKey: MonthKey;
  slot: CellSlot;
}

/** Resultado de la última acción de la grilla (pegado, relleno). */
export interface ActionResult {
  message: string;
  warning?: string;
}

/** Celda seleccionada: fila y posición horizontal (índice en `positions`). */
interface Selection {
  rowId: string;
  pos: number;
}

interface Options {
  containerRef: RefObject<HTMLElement>;
  /** Filas enfocables: visibles y fuera de secciones/subgrupos colapsados. */
  focusableRowIds: readonly string[];
  /** Todas las filas (incluidas ocultas), en orden, para avisar saltos. */
  allRowIds: readonly string[];
  /** Filas del plan; definen qué subcolumnas escribe cada una. */
  rows: readonly Pick<ColumnarRow, 'id' | 'section'>[];
  monthKeys: readonly MonthKey[];
  paymentView: PaymentView;
  cells: ReadonlyMap<string, number>;
  onApplyChanges?: (label: string, changes: CellChangeRecord[]) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  /** Meses del plan completo (incluye los de años colapsados). */
  planMonthKeys?: readonly MonthKey[];
  collapsedYears?: readonly number[];
  /** Aplica un relleno como un solo paso de deshacer. */
  onApplyFill?: (plan: FillPlan) => void;
}

const VERTICAL: Record<string, 1 | -1> = { ArrowUp: -1, ArrowDown: 1 };
const HORIZONTAL: Record<string, 1 | -1> = { ArrowLeft: -1, ArrowRight: 1 };

const MOVE_KEY: Record<MoveDirection, string> = {
  up: 'ArrowUp',
  down: 'ArrowDown',
  left: 'ArrowLeft',
  right: 'ArrowRight',
};

function cellFromTarget(target: EventTarget | null): CellRef | null {
  const td = (target as HTMLElement | null)?.closest?.('[data-cell]');
  const raw = td?.getAttribute('data-cell');
  return raw ? parseCellKey(raw) : null;
}

const isInput = (t: EventTarget | null) =>
  t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement;

/**
 * Selección, rango y atajos de teclado de la grilla (contracts/ui.md,
 * "Teclado"). La grilla es rectangular sobre posiciones: cada mes visible
 * aporta Débito y Crédito (o solo Total). Solo escritorio (≥ 768 px); en
 * móvil no hay rangos, pegado de bloques ni atajos.
 */
export function useColumnarGridNavigation({
  containerRef,
  focusableRowIds,
  allRowIds,
  rows,
  monthKeys,
  paymentView,
  cells,
  onApplyChanges,
  onUndo,
  onRedo,
  planMonthKeys,
  collapsedYears,
  onApplyFill,
}: Options) {
  const [enabled, setEnabled] = useState(true);
  const [anchor, setAnchor] = useState<Selection | null>(null);
  const [focus, setFocus] = useState<Selection | null>(null);
  const [actionResult, setActionResult] = useState<ActionResult | null>(null);
  const [selectedMonthKey, setSelectedMonthKey] = useState<MonthKey | null>(
    null
  );
  const extendingRef = useRef(false);
  /** Posición horizontal que conservan ↑/↓ al cruzar filas de otro tipo. */
  const columnRef = useRef<number | null>(null);
  const verticalRef = useRef(false);

  useEffect(() => {
    const update = () => setEnabled(window.innerWidth >= DESKTOP_MIN_WIDTH);
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  const positions = useMemo(
    () => buildPositions([...monthKeys], paymentView),
    [monthKeys, paymentView]
  );
  const rowById = useMemo(() => new Map(rows.map((r) => [r.id, r])), [rows]);

  const posOf = useCallback(
    (monthKey: MonthKey, slot?: CellSlot) => {
      const exact = positions.findIndex(
        (p) =>
          p.monthKey === monthKey && (slot === undefined || p.slot === slot)
      );
      return exact >= 0
        ? exact
        : positions.findIndex((p) => p.monthKey === monthKey);
    },
    [positions]
  );

  const focusPosition = useCallback(
    (rowId: string, pos: number) => {
      const row = rowById.get(rowId);
      const position = positions[pos];
      if (!row || !position) return;
      const { domSlot } = resolveCell(row, position, paymentView);
      containerRef.current
        ?.querySelector<HTMLElement>(
          `[data-cell="${domCellId(rowId, position.monthKey, domSlot)}"]`
        )
        ?.focus();
    },
    [containerRef, rowById, positions, paymentView]
  );

  /** Destino de una flecha desde `from`, o null en los bordes. */
  const neighbor = useCallback(
    (from: Selection, key: string): Selection | null => {
      const row = rowById.get(from.rowId);
      const r = focusableRowIds.indexOf(from.rowId);
      if (!row || r < 0 || from.pos < 0) return null;
      if (key in VERTICAL) {
        const nr = focusableRowIds[r + VERTICAL[key]];
        return nr === undefined
          ? null
          : { rowId: nr, pos: columnRef.current ?? from.pos };
      }
      const delta = HORIZONTAL[key];
      if (!delta) return null;
      const next = stepHorizontal(row, from.pos, delta, positions, paymentView);
      return next === from.pos ? null : { rowId: from.rowId, pos: next };
    },
    [rowById, focusableRowIds, positions, paymentView]
  );

  const goTo = useCallback(
    (target: Selection, vertical: boolean) => {
      verticalRef.current = vertical;
      focusPosition(target.rowId, target.pos);
      verticalRef.current = false;
    },
    [focusPosition]
  );

  /** Mueve el foco tras confirmar una edición (Enter / Tab). */
  const move = useCallback(
    (
      rowId: string,
      monthKey: MonthKey,
      dir: MoveDirection,
      slot?: CellSlot
    ) => {
      const key = MOVE_KEY[dir];
      const next = neighbor({ rowId, pos: posOf(monthKey, slot) }, key);
      if (next) goTo(next, key in VERTICAL);
    },
    [neighbor, posOf, goTo]
  );

  const range = useMemo(() => {
    if (!anchor || !focus) return null;
    const ar = focusableRowIds.indexOf(anchor.rowId);
    const fr = focusableRowIds.indexOf(focus.rowId);
    if (ar < 0 || fr < 0 || anchor.pos < 0 || focus.pos < 0) return null;
    return {
      r0: Math.min(ar, fr),
      r1: Math.max(ar, fr),
      c0: Math.min(anchor.pos, focus.pos),
      c1: Math.max(anchor.pos, focus.pos),
    };
  }, [anchor, focus, focusableRowIds]);

  /** Posiciones [desde, hasta] seleccionadas en la fila, o null. */
  const rangeFor = useCallback(
    (rowId: string): [GridPosition, GridPosition] | null => {
      if (!range || (range.r0 === range.r1 && range.c0 === range.c1))
        return null;
      const r = focusableRowIds.indexOf(rowId);
      if (r < range.r0 || r > range.r1) return null;
      return [positions[range.c0], positions[range.c1]];
    },
    [range, focusableRowIds, positions]
  );

  /** Celdas escribibles del rango: una entrada por (fila, mes, tipo de pago). */
  const selectedCells = useCallback((): {
    rowId: string;
    monthKey: MonthKey;
    paymentType: 'debit' | 'credit';
  }[] => {
    const box = range ?? (anchor ? singleBox(anchor, focusableRowIds) : null);
    if (!box) return [];
    const out: ReturnType<typeof selectedCells> = [];
    const seen = new Set<string>();
    for (let r = box.r0; r <= box.r1; r++) {
      const row = rowById.get(focusableRowIds[r]);
      if (!row) continue;
      for (let c = box.c0; c <= box.c1; c++) {
        const resolved = resolveCell(row, positions[c], paymentView);
        if (!resolved.editable) continue;
        for (const paymentType of resolved.storage) {
          const key = cellKey(row.id, resolved.monthKey, paymentType);
          if (seen.has(key)) continue;
          seen.add(key);
          out.push({ rowId: row.id, monthKey: resolved.monthKey, paymentType });
        }
      }
    }
    return out;
  }, [range, anchor, focusableRowIds, rowById, positions, paymentView]);

  const toSelection = useCallback(
    (ref: CellRef): Selection => ({
      rowId: ref.rowId,
      pos: posOf(ref.monthKey, ref.slot),
    }),
    [posOf]
  );

  const onFocus = useCallback(
    (e: FocusEvent) => {
      if (!enabled) return;
      const ref = cellFromTarget(e.target);
      if (!ref) return;
      const sel = toSelection(ref);
      setSelectedMonthKey(null);
      if (!verticalRef.current) columnRef.current = sel.pos;
      if (extendingRef.current) {
        setFocus(sel);
      } else {
        setAnchor(sel);
        setFocus(sel);
      }
    },
    [enabled, toSelection]
  );

  const onMouseDown = useCallback(
    (e: MouseEvent) => {
      if (!enabled || !e.shiftKey || isInput(e.target)) return;
      const ref = cellFromTarget(e.target);
      if (!ref || !anchor) return;
      e.preventDefault();
      setFocus(toSelection(ref));
    },
    [enabled, anchor, toSelection]
  );

  /** Origen del relleno: el mes seleccionado, o la celda/rango enfocado. */
  const fillSource = useMemo<FillSource | null>(() => {
    if (selectedMonthKey !== null) {
      return { kind: 'month', monthKey: selectedMonthKey };
    }
    const box = range ?? (anchor ? singleBox(anchor, focusableRowIds) : null);
    if (!box) return null;
    return {
      kind: 'range',
      rowIds: focusableRowIds.slice(box.r0, box.r1 + 1),
      positions: positions.slice(box.c0, box.c1 + 1),
    };
  }, [selectedMonthKey, range, anchor, focusableRowIds, positions]);

  const planMonths = planMonthKeys ?? monthKeys;

  const fillParams = useMemo<Omit<
    PlanFillParams,
    'dropMonthKey'
  > | null>(() => {
    if (!fillSource) return null;
    const last = lastSelectedMonthKey(fillSource);
    if (last === null) return null;
    return {
      source: fillSource,
      lastSelectedMonthKey: last,
      rows: focusableRowIds.flatMap((id) => {
        const row = rowById.get(id);
        return row ? [row] : [];
      }),
      planMonthKeys: planMonths,
      cells,
      collapsedYears: collapsedYears ?? [],
      paymentView,
    };
  }, [
    fillSource,
    focusableRowIds,
    rowById,
    planMonths,
    cells,
    collapsedYears,
    paymentView,
  ]);

  const applyFillPlan = useCallback(
    (plan: FillPlan) => {
      const message = describeFillResult(plan);
      if (message === null) return;
      if (onApplyFill) onApplyFill(plan);
      else onApplyChanges?.(FILL_UNDO_LABEL, plan.changes);
      setActionResult({ message });
    },
    [onApplyFill, onApplyChanges]
  );

  /** Mes final del relleno para la columna bajo el puntero. */
  const resolveFillDrop = useCallback(
    (target: DropTarget | null): number | null =>
      target === null || !fillSource
        ? null
        : resolveDropMonth(
            target,
            planMonths,
            lastSelectedMonthKey(fillSource)
          ),
    [fillSource, planMonths]
  );

  const commitFill = useCallback(
    (dropMonthKey: MonthKey) => {
      if (fillParams) applyFillPlan(planFill({ ...fillParams, dropMonthKey }));
    },
    [fillParams, applyFillPlan]
  );

  const fillToLastMonth = useCallback(() => {
    if (fillParams) applyFillPlan(fillToEnd(fillParams));
  }, [fillParams, applyFillPlan]);

  /** Rango destino de un arrastre en curso hasta `dropMonthKey`. */
  const fillPreviewFor = useCallback(
    (dropMonthKey: MonthKey | null): FillPreview | null => {
      if (!fillParams || dropMonthKey === null) return null;
      const targets = planMonths.filter(
        (mk) => mk > fillParams.lastSelectedMonthKey && mk <= dropMonthKey
      );
      if (targets.length === 0) return null;
      const sources = fillSourcesFromSelection(
        fillParams.source,
        fillParams.rows,
        paymentView
      );
      return {
        rowIds: new Set(sources.map((s) => s.rowId)),
        slots: Array.from(new Set(sources.map((s) => s.paymentType))),
        fromMonthKey: targets[0],
        toMonthKey: targets[targets.length - 1],
      };
    },
    [fillParams, planMonths, paymentView]
  );

  /** Celda que aloja el tirador: esquina inferior derecha de la selección. */
  const fillHandleAnchor = useMemo<CellRef | null>(() => {
    if (!enabled || !fillSource) return null;
    let rowId: string | undefined;
    let editable = false;
    let position: GridPosition | undefined;
    if (fillSource.kind === 'month') {
      rowId = focusableRowIds[focusableRowIds.length - 1];
      position = positions
        .filter((p) => p.monthKey === fillSource.monthKey)
        .pop();
      editable = focusableRowIds.some((id) => {
        const row = rowById.get(id);
        return (
          !!row &&
          !!position &&
          resolveCell(row, position, paymentView).editable
        );
      });
    } else {
      rowId = fillSource.rowIds[fillSource.rowIds.length - 1];
      position = fillSource.positions[fillSource.positions.length - 1];
      editable = fillSource.rowIds.some((id) => {
        const row = rowById.get(id);
        return (
          !!row &&
          fillSource.positions.some(
            (p) => resolveCell(row, p, paymentView).editable
          )
        );
      });
    }
    const row = rowId ? rowById.get(rowId) : undefined;
    if (!row || !position || !editable) return null;
    const { domSlot } = resolveCell(row, position, paymentView);
    return { rowId: row.id, monthKey: position.monthKey, slot: domSlot };
  }, [enabled, fillSource, focusableRowIds, positions, rowById, paymentView]);

  const onKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (!enabled || isInput(e.target)) return;
      const ref = cellFromTarget(e.target);
      if (!ref) return;
      const mod = e.ctrlKey || e.metaKey;
      const from = focus ?? toSelection(ref);

      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) onRedo?.();
        else onUndo?.();
        return;
      }
      if (mod && e.shiftKey && e.key === 'ArrowRight') {
        e.preventDefault();
        fillToLastMonth();
        return;
      }
      if (e.key === 'Tab' && !mod && !e.altKey) {
        const next = neighbor(from, e.shiftKey ? 'ArrowLeft' : 'ArrowRight');
        // En los bordes se deja el Tab nativo para poder salir de la grilla.
        if (!next) return;
        e.preventDefault();
        goTo(next, false);
        return;
      }
      if (e.key in VERTICAL || e.key in HORIZONTAL) {
        const next = neighbor(from, e.key);
        e.preventDefault();
        if (!next) return;
        if (e.shiftKey) extendingRef.current = true;
        goTo(next, e.key in VERTICAL);
        extendingRef.current = false;
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault();
        const changes: CellChangeRecord[] = selectedCells().flatMap((c) => {
          const before =
            cells.get(cellKey(c.rowId, c.monthKey, c.paymentType)) ?? 0;
          return before === 0 ? [] : [{ ...c, before, after: 0 }];
        });
        if (changes.length > 0) onApplyChanges?.('Borrar celdas', changes);
      }
    },
    [
      enabled,
      focus,
      toSelection,
      neighbor,
      goTo,
      selectedCells,
      cells,
      onApplyChanges,
      onUndo,
      onRedo,
      fillToLastMonth,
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

  // Esc quita la selección de mes aunque el foco esté en el encabezado.
  useEffect(() => {
    if (!enabled || selectedMonthKey === null) return;
    const handler = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedMonthKey(null);
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [enabled, selectedMonthKey]);

  const selectMonth = useCallback(
    (monthKey: MonthKey) => {
      if (enabled) setSelectedMonthKey(monthKey);
    },
    [enabled]
  );
  const clearMonthSelection = useCallback(() => setSelectedMonthKey(null), []);

  const onPaste = useCallback(
    (e: ClipboardEvent) => {
      if (!enabled || isInput(e.target)) return;
      const ref = cellFromTarget(e.target);
      if (!ref) return;
      e.preventDefault();
      const text = e.clipboardData?.getData('text') ?? '';
      const block = parseClipboardBlock(text);
      if (!block.ok) {
        setActionResult({
          message: `El bloque supera el máximo de ${COLUMNAR_LIMITS.MAX_PASTE_ROWS} filas × ${COLUMNAR_LIMITS.MAX_PASTE_COLS} columnas.`,
        });
        return;
      }
      const rowById = new Map(rows.map((r) => [r.id, r]));
      const visibleRows = focusableRowIds.flatMap((id) => {
        const row = rowById.get(id);
        return row ? [row] : [];
      });
      const from = range
        ? {
            rowId: focusableRowIds[range.r0],
            monthKey: positions[range.c0].monthKey,
            slot: positions[range.c0].slot,
          }
        : { rowId: ref.rowId, monthKey: ref.monthKey, slot: ref.slot };
      const plan = planPaste(block.rows, from, visibleRows, positions, {
        cells,
        paymentView,
        allRowIds,
      });
      if (plan.changes.length > 0)
        onApplyChanges?.('Pegar bloque', plan.changes);
      setActionResult({
        message: `${plan.pasted} celdas pegadas, ${plan.skipped} omitidas`,
        warning: plan.skippedHiddenOrCollapsed
          ? 'Se saltaron filas ocultas o colapsadas'
          : undefined,
      });
    },
    [
      enabled,
      range,
      focusableRowIds,
      positions,
      rows,
      paymentView,
      cells,
      allRowIds,
      onApplyChanges,
    ]
  );

  const selected = useMemo<CellRef | null>(() => {
    const position = focus ? positions[focus.pos] : undefined;
    return focus && position
      ? { rowId: focus.rowId, monthKey: position.monthKey, slot: position.slot }
      : null;
  }, [focus, positions]);

  return {
    enabled,
    move,
    rangeFor,
    selected: selected,
    selectedMonthKey,
    selectMonth,
    clearMonthSelection,
    fillSource,
    fillHandleAnchor,
    fillPreviewFor,
    resolveFillDrop,
    commitFill,
    showActionResult: (message: string, warning?: string) =>
      setActionResult({ message, warning }),
    actionResult,
    dismissActionResult: () => setActionResult(null),
    tableProps: { onFocus, onKeyDown, onMouseDown, onPaste },
  };
}

function singleBox(sel: Selection, rowIds: readonly string[]) {
  const r = rowIds.indexOf(sel.rowId);
  return r < 0 || sel.pos < 0
    ? null
    : { r0: r, r1: r, c0: sel.pos, c1: sel.pos };
}
