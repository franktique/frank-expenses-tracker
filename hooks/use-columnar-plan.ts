'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import {
  ApiError,
  addRow as addRowRequest,
  addSubgroup as addSubgroupRequest,
  deleteMonth,
  deleteRow as deleteRowRequest,
  deleteSubgroup as deleteSubgroupRequest,
  fetchActuals,
  fetchCategoryOptions,
  fetchPlan,
  patchPlan,
  patchRow as patchRowRequest,
  patchSubgroup as patchSubgroupRequest,
  postMonths,
  putCells,
  reorderRows,
  type ActionResult,
  type CategoryOption,
  type PatchRowBody,
  type ReorderItem,
} from '@/lib/columnar-plan/api-client';
import {
  buildComparison,
  type ActualsResponse,
} from '@/lib/columnar-plan/compare';
import {
  computePlanTotals,
  type PlanTotals,
} from '@/lib/columnar-plan/calculations';
import {
  balanceToCents,
  centsToDecimalString,
  parseDecimalToCents,
} from '@/lib/columnar-plan/money';
import { monthRange } from '@/lib/columnar-plan/months';
import { moveRow } from '@/lib/columnar-plan/row-order';
import { sanitizeViewState } from '@/lib/columnar-plan/view-state';
import {
  canDuplicateToNext,
  clearMonth as clearMonthChanges,
  copyToMonths as copyToMonthsChanges,
  duplicateMonth as duplicateMonthChanges,
  FILL_UNDO_LABEL,
  fillRight as fillRightChanges,
  type FillPlan,
  increaseRow as increaseRowChanges,
  type PaymentSlots,
} from '@/lib/columnar-plan/fill-actions';
import {
  emptyUndoStack,
  push as pushUndo,
  pruneUndoStack,
  redo as redoStack,
  undo as undoStack,
  type CellChangeRecord,
  type UndoStack,
} from '@/lib/columnar-plan/undo-stack';
import type { PreloadChanges } from '@/lib/columnar-plan/preload-mapping';
import type {
  ColumnarCell,
  ColumnarPlan,
  ColumnarPlanDetail,
  ColumnarRow,
  ColumnarSubgroup,
  ColumnarViewState,
  PaymentType,
  PaymentView,
} from '@/types/columnar-plan';
import { parseCellKey } from '@/lib/columnar-plan/cell-key';
import { cellKey, useColumnarAutosave } from './use-columnar-autosave';

export type ColumnarPlanStatus = 'loading' | 'notFound' | 'ready' | 'error';

interface State {
  status: ColumnarPlanStatus;
  plan: ColumnarPlan | null;
  subgroups: ColumnarSubgroup[];
  rows: ColumnarRow[];
  /** `${rowId}:${monthKey}:${paymentType}` → centavos; ausencia = 0 */
  cells: Map<string, number>;
  error: string | null;
}

type Action =
  | { type: 'LOADED'; detail: ColumnarPlanDetail }
  | { type: 'NOT_FOUND' }
  | { type: 'ERROR'; message: string }
  | { type: 'SET_VIEW_STATE'; viewState: ColumnarViewState }
  | { type: 'SET_CELL'; key: string; cents: number }
  | { type: 'SET_CELLS'; values: { key: string; cents: number }[] }
  | {
      type: 'PRELOADED';
      rows: ColumnarRow[];
      values: { key: string; cents: number }[];
      revision: number;
    }
  | { type: 'ROW_ADDED'; row: ColumnarRow; revision: number }
  | { type: 'ROW_PATCHED'; row: ColumnarRow; revision: number }
  | { type: 'ROW_REMOVED'; rowId: string; revision: number }
  | { type: 'ROWS_REORDERED'; items: ReorderItem[]; revision: number }
  | { type: 'SUBGROUP_ADDED'; subgroup: ColumnarSubgroup; revision: number }
  | { type: 'SUBGROUP_PATCHED'; subgroup: ColumnarSubgroup; revision: number }
  | { type: 'SUBGROUP_REMOVED'; subgroupId: string; revision: number }
  | {
      type: 'PLAN_UPDATED';
      plan: ColumnarPlan;
      removeMonthKey?: number;
      addCells?: ColumnarCell[];
    };

const initialState: State = {
  status: 'loading',
  plan: null,
  subgroups: [],
  rows: [],
  cells: new Map(),
  error: null,
};

function toCellMap(cells: ColumnarCell[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const c of cells) {
    const cents = parseDecimalToCents(c.amount, { allowNegative: true });
    if (cents) map.set(cellKey(c.rowId, c.monthKey, c.paymentType), cents);
  }
  return map;
}

function withRevision(plan: ColumnarPlan | null, revision: number) {
  return plan ? { ...plan, revision } : plan;
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'LOADED':
      return {
        status: 'ready',
        plan: action.detail.plan,
        subgroups: action.detail.subgroups,
        rows: action.detail.rows,
        cells: toCellMap(action.detail.cells),
        error: null,
      };
    case 'NOT_FOUND':
      return { ...initialState, status: 'notFound' };
    case 'ERROR':
      // Si ya había datos (recarga fallida) se conservan.
      return state.plan
        ? { ...state, error: action.message }
        : { ...initialState, status: 'error', error: action.message };
    case 'SET_VIEW_STATE':
      return state.plan
        ? { ...state, plan: { ...state.plan, viewState: action.viewState } }
        : state;
    case 'SET_CELL': {
      const cells = new Map(state.cells);
      if (action.cents === 0) cells.delete(action.key);
      else cells.set(action.key, action.cents);
      return { ...state, cells };
    }
    case 'SET_CELLS': {
      const cells = new Map(state.cells);
      for (const { key, cents } of action.values) {
        if (cents === 0) cells.delete(key);
        else cells.set(key, cents);
      }
      return { ...state, cells };
    }
    case 'PRELOADED': {
      const cells = new Map(state.cells);
      for (const { key, cents } of action.values) {
        if (cents === 0) cells.delete(key);
        else cells.set(key, cents);
      }
      return {
        ...state,
        plan: withRevision(state.plan, action.revision),
        rows: [...state.rows, ...action.rows],
        cells,
      };
    }
    case 'ROW_ADDED':
      return {
        ...state,
        plan: withRevision(state.plan, action.revision),
        rows: [...state.rows, action.row],
      };
    case 'ROW_PATCHED':
      return {
        ...state,
        plan: withRevision(state.plan, action.revision),
        rows: state.rows.map((r) => (r.id === action.row.id ? action.row : r)),
      };
    case 'ROW_REMOVED': {
      const cells = new Map(state.cells);
      for (const key of Array.from(cells.keys())) {
        if (parseCellKey(key)?.rowId === action.rowId) cells.delete(key);
      }
      return {
        ...state,
        plan: withRevision(state.plan, action.revision),
        rows: state.rows.filter((r) => r.id !== action.rowId),
        cells,
      };
    }
    case 'ROWS_REORDERED': {
      const byId = new Map(action.items.map((i) => [i.rowId, i]));
      return {
        ...state,
        plan: withRevision(state.plan, action.revision),
        rows: state.rows.map((r) => {
          const item = byId.get(r.id);
          return item
            ? {
                ...r,
                displayOrder: item.displayOrder,
                subgroupId: item.subgroupId,
              }
            : r;
        }),
      };
    }
    case 'SUBGROUP_ADDED':
      return {
        ...state,
        plan: withRevision(state.plan, action.revision),
        subgroups: [...state.subgroups, action.subgroup],
      };
    case 'SUBGROUP_PATCHED':
      return {
        ...state,
        plan: withRevision(state.plan, action.revision),
        subgroups: state.subgroups.map((g) =>
          g.id === action.subgroup.id ? action.subgroup : g
        ),
      };
    case 'SUBGROUP_REMOVED':
      return {
        ...state,
        plan: withRevision(state.plan, action.revision),
        subgroups: state.subgroups.filter((g) => g.id !== action.subgroupId),
        rows: state.rows.map((r) =>
          r.subgroupId === action.subgroupId ? { ...r, subgroupId: null } : r
        ),
      };
    case 'PLAN_UPDATED': {
      let cells = state.cells;
      if (action.removeMonthKey !== undefined || action.addCells) {
        cells = new Map(state.cells);
        if (action.removeMonthKey !== undefined) {
          for (const key of Array.from(cells.keys())) {
            if (parseCellKey(key)?.monthKey === action.removeMonthKey) {
              cells.delete(key);
            }
          }
        }
        for (const [key, cents] of toCellMap(action.addCells ?? [])) {
          cells.set(key, cents);
        }
      }
      return {
        ...state,
        plan: state.plan
          ? { ...action.plan, viewState: state.plan.viewState }
          : action.plan,
        cells,
      };
    }
  }
}

const errorMessage = (e: unknown) =>
  e instanceof ApiError ? e.message : 'No se pudo completar la acción';

export function useColumnarPlan(planId: string) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const autosave = useColumnarAutosave({ planId });
  const {
    enqueue,
    flush,
    setRevision,
    resetRevision,
    publishRevision,
    hold,
    release,
    getPendingCount,
    getRevision,
    clearConflict,
    markConflict,
    reset: resetAutosave,
  } = autosave;
  const undoRef = useRef<UndoStack>(emptyUndoStack());
  const [undoState, setUndoState] = useState({
    canUndo: false,
    canRedo: false,
  });
  const setUndo = useCallback((next: UndoStack) => {
    undoRef.current = next;
    setUndoState({
      canUndo: next.past.length > 0,
      canRedo: next.future.length > 0,
    });
  }, []);
  const planRef = useRef<ColumnarPlan | null>(null);
  planRef.current = state.plan;
  const rowsRef = useRef<ColumnarRow[]>([]);
  rowsRef.current = state.rows;

  const load = useCallback(async () => {
    try {
      const detail = await fetchPlan(planId);
      resetRevision(detail.plan.revision);
      clearConflict();
      resetAutosave();
      setUndo(emptyUndoStack());
      dispatch({ type: 'LOADED', detail });
    } catch (e) {
      if (e instanceof ApiError && e.code === 'PLAN_NOT_FOUND') {
        dispatch({ type: 'NOT_FOUND' });
      } else {
        dispatch({ type: 'ERROR', message: errorMessage(e) });
      }
    }
  }, [planId, resetRevision, clearConflict, resetAutosave, setUndo]);

  useEffect(() => {
    void load();
  }, [load]);

  const cellsRef = useRef<ReadonlyMap<string, number>>(state.cells);
  cellsRef.current = state.cells;

  /** Escribe valores en memoria y los guarda como un único lote. */
  const writeBatch = useCallback(
    (
      values: {
        rowId: string;
        monthKey: number;
        paymentType: PaymentType;
        amount: number;
      }[]
    ) => {
      if (values.length === 0) return;
      dispatch({
        type: 'SET_CELLS',
        values: values.map((v) => ({
          key: cellKey(v.rowId, v.monthKey, v.paymentType),
          cents: v.amount,
        })),
      });
      enqueue(
        values.map((v) => ({
          rowId: v.rowId,
          monthKey: v.monthKey,
          paymentType: v.paymentType,
          amount: centsToDecimalString(v.amount),
        })),
        { immediate: true }
      );
    },
    [enqueue]
  );

  /** Un paso de deshacer = un lote de guardado inmediato. */
  const applyChanges = useCallback(
    (label: string, changes: CellChangeRecord[]) => {
      if (changes.length === 0) return;
      setUndo(pushUndo(undoRef.current, { label, changes }));
      writeBatch(
        changes.map((c) => ({
          rowId: c.rowId,
          monthKey: c.monthKey,
          paymentType: c.paymentType,
          amount: c.after,
        }))
      );
    },
    [setUndo, writeBatch]
  );

  const setCell = useCallback(
    (
      rowId: string,
      monthKey: number,
      paymentType: PaymentType,
      cents: number
    ) => {
      const key = cellKey(rowId, monthKey, paymentType);
      const before = cellsRef.current.get(key) ?? 0;
      if (before === cents) return;
      const change = { rowId, monthKey, paymentType, before, after: cents };
      setUndo(
        pushUndo(undoRef.current, { label: 'Editar celda', changes: [change] })
      );
      dispatch({ type: 'SET_CELL', key, cents });
      enqueue([
        { rowId, monthKey, paymentType, amount: centsToDecimalString(cents) },
      ]);
    },
    [enqueue, setUndo]
  );

  const undo = useCallback(() => {
    const r = undoStack(undoRef.current);
    if (!r.apply) return;
    setUndo(r.stack);
    writeBatch(r.apply);
  }, [setUndo, writeBatch]);

  const redo = useCallback(() => {
    const r = redoStack(undoRef.current);
    if (!r.apply) return;
    setUndo(r.stack);
    writeBatch(r.apply);
  }, [setUndo, writeBatch]);

  /** Cambios estructurales: esperan el flush de la cola y son directos (R10). */
  const structural = useCallback(
    async <
      T extends { revision: number; conflict: boolean; plan: ColumnarPlan },
    >(
      run: (baseRevision: number) => Promise<T>,
      after?: (res: T) => Partial<Action & { type: 'PLAN_UPDATED' }>
    ) => {
      setActionError(null);
      setBusy(true);
      hold();
      try {
        if (!(await flush({ bypassHold: true }))) {
          setActionError('Hay cambios sin guardar; inténtalo de nuevo.');
          return;
        }
        const res = await run(getRevision());
        setRevision(res.revision);
        publishRevision(res.revision);
        if (res.conflict) markConflict();
        dispatch({ type: 'PLAN_UPDATED', plan: res.plan, ...after?.(res) });
        setUndo(
          pruneUndoStack(
            undoRef.current,
            new Set(rowsRef.current.map((r) => r.id)),
            {
              startMonthKey: res.plan.startMonthKey,
              monthCount: res.plan.monthCount,
            }
          )
        );
      } catch (e) {
        setActionError(errorMessage(e));
      } finally {
        release();
        setBusy(false);
      }
    },
    [
      flush,
      getRevision,
      setRevision,
      publishRevision,
      hold,
      release,
      markConflict,
      setUndo,
    ]
  );

  const addMonth = useCallback(
    () =>
      structural((rev) =>
        postMonths(planId, { baseRevision: rev, op: 'append' })
      ),
    [structural, planId]
  );
  const prependMonth = useCallback(
    () =>
      structural((rev) =>
        postMonths(planId, { baseRevision: rev, op: 'prepend' })
      ),
    [structural, planId]
  );
  const addYear = useCallback(
    () =>
      structural((rev) =>
        postMonths(planId, { baseRevision: rev, op: 'appendYear' })
      ),
    [structural, planId]
  );

  const removeMonth = useCallback(
    (position: 'first' | 'last') => {
      const plan = planRef.current;
      if (!plan) return Promise.resolve();
      const removeMonthKey =
        position === 'first'
          ? plan.startMonthKey
          : plan.startMonthKey + plan.monthCount - 1;
      return structural(
        (rev) => deleteMonth(planId, position, rev),
        () => ({ removeMonthKey })
      );
    },
    [structural, planId]
  );
  const deleteFirstMonth = useCallback(
    () => removeMonth('first'),
    [removeMonth]
  );
  const deleteLastMonth = useCallback(() => removeMonth('last'), [removeMonth]);

  // Al pasar de una casilla de saldo a otra, el segundo guardado puede empezar
  // antes de que termine el primero; en serie, cada uno usa la revisión vigente.
  const balanceQueue = useRef<Promise<unknown>>(Promise.resolve());
  const enqueueBalance = useCallback(<T>(save: () => Promise<T>) => {
    const next = balanceQueue.current.then(save);
    balanceQueue.current = next.catch(() => undefined);
    return next;
  }, []);

  const setInitialBalance = useCallback(
    (cents: number) =>
      enqueueBalance(() =>
        structural((rev) =>
          patchPlan(planId, {
            baseRevision: rev,
            initialBalance: centsToDecimalString(cents),
          })
        )
      ),
    [enqueueBalance, structural, planId]
  );

  /**
   * Cambio estructural de filas/subgrupos (R10): espera el flush, usa la
   * revisión vigente y devuelve un resultado para mostrar errores en línea.
   * `remainingRowIds` poda el historial de deshacer cuando se quitan filas.
   */
  const mutate = useCallback(
    async <T extends { revision: number; conflict: boolean }>(
      run: (baseRevision: number) => Promise<T>,
      apply: (res: T) => Action,
      remainingRowIds?: () => Set<string>
    ): Promise<ActionResult> => {
      setActionError(null);
      setBusy(true);
      hold();
      try {
        if (!(await flush({ bypassHold: true }))) {
          const message = 'Hay cambios sin guardar; inténtalo de nuevo.';
          setActionError(message);
          return { ok: false, message };
        }
        const res = await run(getRevision());
        setRevision(res.revision);
        publishRevision(res.revision);
        if (res.conflict) markConflict();
        dispatch(apply(res));
        const plan = planRef.current;
        if (remainingRowIds && plan) {
          setUndo(
            pruneUndoStack(undoRef.current, remainingRowIds(), {
              startMonthKey: plan.startMonthKey,
              monthCount: plan.monthCount,
            })
          );
        }
        return { ok: true };
      } catch (e) {
        const message = errorMessage(e);
        // Errores de validación se muestran junto al campo, no globalmente.
        if (!(e instanceof ApiError && (e.field || e.status === 409))) {
          setActionError(message);
        }
        return {
          ok: false,
          message,
          field: e instanceof ApiError ? e.field : undefined,
        };
      } finally {
        release();
        setBusy(false);
      }
    },
    [
      flush,
      getRevision,
      setRevision,
      publishRevision,
      hold,
      release,
      markConflict,
      setUndo,
    ]
  );

  const addCategoryRow = useCallback(
    (categoryId: string, subgroupId: string | null) =>
      mutate(
        (rev) =>
          addRowRequest(planId, {
            baseRevision: rev,
            section: 'expense',
            categoryId,
            subgroupId,
          }),
        (res) => ({ type: 'ROW_ADDED', row: res.row, revision: res.revision })
      ),
    [mutate, planId]
  );
  const addConceptRow = useCallback(
    (section: 'income' | 'saving', name: string) =>
      mutate(
        (rev) => addRowRequest(planId, { baseRevision: rev, section, name }),
        (res) => ({ type: 'ROW_ADDED', row: res.row, revision: res.revision })
      ),
    [mutate, planId]
  );
  const patchRowAction = useCallback(
    (rowId: string, body: Omit<PatchRowBody, 'baseRevision'>) =>
      mutate(
        (rev) => patchRowRequest(planId, rowId, { baseRevision: rev, ...body }),
        (res) => ({ type: 'ROW_PATCHED', row: res.row, revision: res.revision })
      ),
    [mutate, planId]
  );
  const renameRow = useCallback(
    (rowId: string, name: string) => patchRowAction(rowId, { name }),
    [patchRowAction]
  );
  const setRowHidden = useCallback(
    (rowId: string, isHidden: boolean) => patchRowAction(rowId, { isHidden }),
    [patchRowAction]
  );
  const setRowInitialBalance = useCallback(
    (rowId: string, cents: number) =>
      enqueueBalance(() =>
        patchRowAction(rowId, { initialBalance: centsToDecimalString(cents) })
      ),
    [enqueueBalance, patchRowAction]
  );
  const assignSubgroup = useCallback(
    (rowId: string, subgroupId: string | null) =>
      patchRowAction(rowId, { subgroupId }),
    [patchRowAction]
  );
  const removeRow = useCallback(
    (rowId: string) =>
      mutate(
        (rev) => deleteRowRequest(planId, rowId, rev),
        (res) => ({ type: 'ROW_REMOVED', rowId, revision: res.revision }),
        () =>
          new Set(
            rowsRef.current.filter((r) => r.id !== rowId).map((r) => r.id)
          )
      ),
    [mutate, planId]
  );
  const moveRowAction = useCallback(
    (rowId: string, direction: 'up' | 'down') => {
      const items = moveRow(rowsRef.current, rowId, direction);
      if (!items) return Promise.resolve<ActionResult>({ ok: true });
      return mutate(
        (rev) => reorderRows(planId, rev, items),
        (res) => ({ type: 'ROWS_REORDERED', items, revision: res.revision })
      );
    },
    [mutate, planId]
  );

  const addSubgroup = useCallback(
    (name: string) =>
      mutate(
        (rev) => addSubgroupRequest(planId, rev, name),
        (res) => ({
          type: 'SUBGROUP_ADDED',
          subgroup: res.subgroup,
          revision: res.revision,
        })
      ),
    [mutate, planId]
  );
  const renameSubgroup = useCallback(
    (id: string, name: string) =>
      mutate(
        (rev) => patchSubgroupRequest(planId, id, { baseRevision: rev, name }),
        (res) => ({
          type: 'SUBGROUP_PATCHED',
          subgroup: res.subgroup,
          revision: res.revision,
        })
      ),
    [mutate, planId]
  );
  const deleteSubgroup = useCallback(
    (id: string) =>
      mutate(
        (rev) => deleteSubgroupRequest(planId, id, rev),
        (res) => ({
          type: 'SUBGROUP_REMOVED',
          subgroupId: id,
          revision: res.revision,
        })
      ),
    [mutate, planId]
  );

  const [categories, setCategories] = useState<CategoryOption[]>([]);
  const [categoriesLoading, setCategoriesLoading] = useState(false);
  const [categoriesError, setCategoriesError] = useState<string | null>(null);
  const loadCategories = useCallback(async () => {
    setCategoriesLoading(true);
    setCategoriesError(null);
    try {
      setCategories(await fetchCategoryOptions());
    } catch {
      setCategoriesError('No se pudieron cargar las categorías');
    } finally {
      setCategoriesLoading(false);
    }
  }, []);

  const allRowIds = () => rowsRef.current.map((r) => r.id);
  const monthKeysRef = useRef<number[]>([]);

  const applyFill = useCallback(
    (plan: FillPlan) => applyChanges(FILL_UNDO_LABEL, plan.changes),
    [applyChanges]
  );

  const fillRight = useCallback(
    (rowId: string, fromMonthKey: number, slots: PaymentSlots) =>
      applyChanges(
        'Rellenar hacia la derecha',
        fillRightChanges(
          rowId,
          fromMonthKey,
          slots,
          monthKeysRef.current,
          cellsRef.current
        )
      ),
    [applyChanges]
  );
  const copyToMonths = useCallback(
    (
      rowId: string,
      sourceMonthKey: number,
      targets: number[],
      slots: PaymentSlots
    ) =>
      applyChanges(
        'Copiar a meses',
        copyToMonthsChanges(
          rowId,
          sourceMonthKey,
          targets,
          slots,
          cellsRef.current
        )
      ),
    [applyChanges]
  );
  const increaseRow = useCallback(
    (
      rowId: string,
      startMonthKey: number,
      basisPoints: number,
      repeatEvery12: boolean,
      slots: PaymentSlots
    ) =>
      applyChanges(
        'Incremento %',
        increaseRowChanges({
          rowId,
          slots,
          startMonthKey,
          basisPoints,
          repeatEvery12,
          monthKeys: monthKeysRef.current,
          cells: cellsRef.current,
        })
      ),
    [applyChanges]
  );
  const clearMonth = useCallback(
    (monthKey: number) =>
      applyChanges(
        'Vaciar mes',
        clearMonthChanges(monthKey, allRowIds(), cellsRef.current)
      ),
    [applyChanges]
  );
  /** Duplica sobre un mes existente (PUT /cells) o al siguiente (POST /months). */
  const duplicateMonth = useCallback(
    async (sourceMonthKey: number, target: number | 'next') => {
      const plan = planRef.current;
      if (!plan) return;
      if (target !== 'next') {
        applyChanges(
          'Duplicar mes',
          duplicateMonthChanges(
            sourceMonthKey,
            target,
            allRowIds(),
            cellsRef.current,
            monthKeysRef.current
          )
        );
        return;
      }
      if (!canDuplicateToNext(plan.monthCount)) return;
      const newMonthKey = plan.startMonthKey + plan.monthCount;
      let added: ColumnarCell[] = [];
      await structural(
        (rev) =>
          postMonths(planId, {
            baseRevision: rev,
            op: 'duplicateToNext',
            sourceMonthKey,
          }),
        (res) => {
          added = res.cells ?? [];
          return { addCells: added };
        }
      );
      // Agregar el mes es estructural: deshacer solo lo deja en 0 (FR-021).
      const changes = added.flatMap((c) => {
        const after =
          parseDecimalToCents(c.amount, { allowNegative: true }) ?? 0;
        return after === 0
          ? []
          : [
              {
                rowId: c.rowId,
                monthKey: newMonthKey,
                paymentType: c.paymentType,
                before: 0,
                after,
              },
            ];
      });
      if (changes.length > 0) {
        setUndo(pushUndo(undoRef.current, { label: 'Duplicar mes', changes }));
      }
    },
    [applyChanges, structural, planId, setUndo]
  );

  /**
   * Precarga: un paso de deshacer y un único PUT /cells con `createRows`.
   * Deshacer restaura solo montos; las filas creadas quedan en 0 (R11).
   */
  const preload = useCallback(
    async (input: PreloadChanges & { label: string }): Promise<boolean> => {
      const { changes, createRows, label } = input;
      if (changes.length === 0 && createRows.length === 0) return true;
      setActionError(null);
      setBusy(true);
      hold();
      try {
        if (!(await flush({ bypassHold: true }))) {
          setActionError('Hay cambios sin guardar; inténtalo de nuevo.');
          return false;
        }
        const res = await putCells(planId, {
          baseRevision: getRevision(),
          changes: changes.map((c) => ({
            rowId: c.rowId,
            monthKey: c.monthKey,
            paymentType: c.paymentType,
            amount: centsToDecimalString(c.after),
          })),
          // `name` de Gastos es solo para el estado local: el servidor usa el
          // nombre de la categoría.
          createRows: createRows.map((r) =>
            r.section === 'expense'
              ? { id: r.id, section: r.section, categoryId: r.categoryId }
              : r
          ),
        });
        setRevision(res.revision);
        publishRevision(res.revision);
        if (res.conflict) markConflict();
        // Mismo orden que el servidor: al final de su sección.
        const next: Record<string, number> = {};
        const created: ColumnarRow[] = createRows.map((r) => {
          const inSection = rowsRef.current.filter(
            (x) => x.section === r.section
          );
          const base = inSection.length
            ? Math.max(...inSection.map((x) => x.displayOrder)) + 1
            : 0;
          const ord = (next[r.section] = (next[r.section] ?? -1) + 1);
          return {
            id: r.id,
            section: r.section,
            name: r.name,
            categoryId: r.section === 'expense' ? r.categoryId : null,
            categoryDeleted: false,
            subgroupId: null,
            displayOrder: base + ord,
            isHidden: false,
          };
        });
        dispatch({
          type: 'PRELOADED',
          rows: created,
          revision: res.revision,
          values: changes.map((c) => ({
            key: cellKey(c.rowId, c.monthKey, c.paymentType),
            cents: c.after,
          })),
        });
        setUndo(pushUndo(undoRef.current, { label, changes }));
        return true;
      } catch (e) {
        setActionError(errorMessage(e));
        return false;
      } finally {
        release();
        setBusy(false);
      }
    },
    [
      flush,
      getRevision,
      setRevision,
      publishRevision,
      hold,
      release,
      markConflict,
      setUndo,
      planId,
    ]
  );

  const monthKeys = useMemo(
    () =>
      state.plan
        ? monthRange(state.plan.startMonthKey, state.plan.monthCount)
        : [],
    [state.plan]
  );

  monthKeysRef.current = monthKeys;

  const initialBalanceCents = balanceToCents(state.plan?.initialBalance);

  const viewState = useMemo(
    () => sanitizeViewState(state.plan?.viewState, state.subgroups, monthKeys),
    [state.plan?.viewState, state.subgroups, monthKeys]
  );
  const viewStateRef = useRef(viewState);
  viewStateRef.current = viewState;
  const viewTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const viewDirty = useRef(false);

  const sendViewState = useCallback((): Promise<void> => {
    if (viewTimer.current) clearTimeout(viewTimer.current);
    viewTimer.current = null;
    if (!viewDirty.current) return Promise.resolve();
    viewDirty.current = false;
    // Sin baseRevision: no cambia `revision`; gana la última escritura (R4).
    return patchPlan(planId, { viewState: viewStateRef.current }).then(
      () => undefined,
      () => {
        // Preferencia de vista: un fallo no debe molestar al usuario.
      }
    );
  }, [planId]);

  /**
   * Recarga el plan. Antes envía el colapso pendiente y guarda las ediciones
   * en cola; si no se pueden guardar, conserva la cola y no recarga (FR-025).
   */
  const reload = useCallback(async () => {
    await sendViewState();
    const saved = await flush();
    if (!saved && getPendingCount() > 0) {
      setActionError(
        'Hay cambios sin guardar; no se recargó el plan para no perderlos.'
      );
      return;
    }
    await load();
  }, [sendViewState, flush, getPendingCount, load]);

  /** Cambia el colapso en memoria y lo guarda con debounce de 500 ms. */
  const updateViewState = useCallback(
    (next: ColumnarViewState) => {
      viewStateRef.current = next;
      viewDirty.current = true;
      dispatch({ type: 'SET_VIEW_STATE', viewState: next });
      if (viewTimer.current) clearTimeout(viewTimer.current);
      viewTimer.current = setTimeout(sendViewState, 500);
    },
    [sendViewState]
  );

  // Al salir, no se pierde el último cambio pendiente.
  useEffect(
    () => () => {
      void sendViewState();
    },
    [sendViewState]
  );

  // "Comparar con real": se carga bajo demanda, solo con la casilla activa.
  const compareWithActual = viewState.compareWithActual === true;
  const [actuals, setActuals] = useState<ActualsResponse | null>(null);
  const [actualsError, setActualsError] = useState<string | null>(null);
  const [actualsLoading, setActualsLoading] = useState(false);
  const planStart = state.plan?.startMonthKey;
  const planMonthCount = state.plan?.monthCount;
  const planReady = state.status === 'ready';
  useEffect(() => {
    if (!compareWithActual || !planReady) return;
    let cancelled = false;
    setActualsLoading(true);
    setActualsError(null);
    fetchActuals(planId)
      .then((data) => !cancelled && setActuals(data))
      .catch((e) => !cancelled && setActualsError(errorMessage(e)))
      .finally(() => !cancelled && setActualsLoading(false));
    return () => {
      cancelled = true;
    };
  }, [compareWithActual, planReady, planId, planStart, planMonthCount]);

  const setCompareWithActual = useCallback(
    (on: boolean) =>
      updateViewState({ ...viewStateRef.current, compareWithActual: on }),
    [updateViewState]
  );

  const paymentView: PaymentView = viewState.paymentView ?? 'split';
  /** Sin revisión ni deshacer: solo cambia la vista. */
  const setPaymentView = useCallback(
    (next: PaymentView) =>
      updateViewState({ ...viewStateRef.current, paymentView: next }),
    [updateViewState]
  );

  const setSavingBalancesOpen = useCallback(
    (open: boolean) =>
      updateViewState({ ...viewStateRef.current, savingBalancesOpen: open }),
    [updateViewState]
  );

  const comparison = useMemo(() => {
    if (!compareWithActual || !actuals) return null;
    const categoryRowIds = new Map<string, string>();
    for (const r of state.rows) {
      if (r.section === 'expense' && r.categoryId) {
        categoryRowIds.set(r.categoryId, r.id);
      }
    }
    return buildComparison(actuals, { categoryRowIds, cells: state.cells });
  }, [compareWithActual, actuals, state.rows, state.cells]);

  const totals: PlanTotals | null = useMemo(
    () =>
      state.plan
        ? computePlanTotals({
            monthKeys,
            rows: state.rows,
            subgroups: state.subgroups,
            cells: state.cells,
            initialBalance: initialBalanceCents,
          })
        : null,
    [
      state.plan,
      state.rows,
      state.subgroups,
      state.cells,
      monthKeys,
      initialBalanceCents,
    ]
  );

  return {
    status: state.status,
    error: state.error,
    plan: state.plan,
    rows: state.rows,
    subgroups: state.subgroups,
    cells: state.cells,
    monthKeys,
    totals,
    viewState,
    updateViewState,
    compareWithActual,
    setCompareWithActual,
    comparison,
    paymentView,
    setPaymentView,
    setSavingBalancesOpen,
    actualsLoading,
    actualsError,
    initialBalanceCents,
    saveStatus: autosave.status,
    pendingKeys: autosave.pendingKeys,
    conflict: autosave.conflict,
    busy,
    actionError,
    dismissActionError: () => setActionError(null),
    errorKeys: autosave.errorKeys,
    saveError: autosave.errorMessage,
    dismissSaveError: autosave.dismissError,
    canUndo: undoState.canUndo,
    canRedo: undoState.canRedo,
    undo,
    redo,
    setCell,
    applyChanges,
    fillRight,
    applyFill,
    copyToMonths,
    increaseRow,
    clearMonth,
    duplicateMonth,
    preload,
    addMonth,
    prependMonth,
    addYear,
    deleteFirstMonth,
    deleteLastMonth,
    setInitialBalance,
    reload,
    categories,
    categoriesLoading,
    categoriesError,
    loadCategories,
    addCategoryRow,
    addConceptRow,
    renameRow,
    setRowHidden,
    setRowInitialBalance,
    assignSubgroup,
    removeRow,
    moveRow: moveRowAction,
    addSubgroup,
    renameSubgroup,
    deleteSubgroup,
  };
}
