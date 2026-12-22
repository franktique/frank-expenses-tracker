import {
  PLAN_SECTIONS,
  type ColumnarSubgroup,
  type ColumnarViewState,
  type MonthKey,
  type PlanSection,
} from '@/types/columnar-plan';
import { fromMonthKey } from './months';

export type GridColumn =
  | { kind: 'month'; monthKey: MonthKey }
  | { kind: 'year'; year: number; collapsed: boolean; partial: boolean };

/** Descarta del viewState guardado lo que ya no existe en el plan. */
export function sanitizeViewState(
  viewState: ColumnarViewState | null | undefined,
  subgroups: ColumnarSubgroup[],
  monthKeys: MonthKey[]
): ColumnarViewState {
  const out: ColumnarViewState = {};
  if (!viewState) return out;
  const unique = <T>(items: T[]) => Array.from(new Set(items));

  if (viewState.collapsedSections) {
    out.collapsedSections = unique(
      viewState.collapsedSections.filter((s) => PLAN_SECTIONS.includes(s))
    );
  }
  if (viewState.collapsedSubgroupIds) {
    const known = new Set(subgroups.map((s) => s.id));
    out.collapsedSubgroupIds = unique(
      viewState.collapsedSubgroupIds.filter((id) => known.has(id))
    );
  }
  if (viewState.collapsedYears) {
    const years = new Set(monthKeys.map((mk) => fromMonthKey(mk).year));
    out.collapsedYears = unique(
      viewState.collapsedYears.filter((y) => years.has(y))
    );
  }
  if (viewState.compareWithActual !== undefined) {
    out.compareWithActual = viewState.compareWithActual;
  }
  if (viewState.paymentView === 'split' || viewState.paymentView === 'total') {
    out.paymentView = viewState.paymentView;
  }
  if (viewState.savingBalancesOpen !== undefined) {
    out.savingBalancesOpen = viewState.savingBalancesOpen;
  }
  return out;
}

function toggled<T>(list: T[] | undefined, item: T): T[] {
  const current = list ?? [];
  return current.includes(item)
    ? current.filter((x) => x !== item)
    : [...current, item];
}

export const toggleSection = (
  vs: ColumnarViewState,
  section: PlanSection
): ColumnarViewState => ({
  ...vs,
  collapsedSections: toggled(vs.collapsedSections, section),
});

export const toggleSubgroup = (
  vs: ColumnarViewState,
  subgroupId: string
): ColumnarViewState => ({
  ...vs,
  collapsedSubgroupIds: toggled(vs.collapsedSubgroupIds, subgroupId),
});

export const toggleYear = (
  vs: ColumnarViewState,
  year: number
): ColumnarViewState => ({
  ...vs,
  collapsedYears: toggled(vs.collapsedYears, year),
});

/**
 * Columnas de la grilla: los meses de cada año (omitidos si el año está
 * colapsado) seguidos de su columna "Total <año>".
 */
export function buildColumns(
  monthKeys: MonthKey[],
  collapsedYears: number[] = []
): GridColumn[] {
  const byYear = new Map<number, MonthKey[]>();
  for (const mk of monthKeys) {
    const year = fromMonthKey(mk).year;
    const list = byYear.get(year);
    if (list) list.push(mk);
    else byYear.set(year, [mk]);
  }
  const columns: GridColumn[] = [];
  byYear.forEach((months, year) => {
    const collapsed = collapsedYears.includes(year);
    if (!collapsed) {
      for (const monthKey of months) columns.push({ kind: 'month', monthKey });
    }
    columns.push({
      kind: 'year',
      year,
      collapsed,
      partial: months.length < 12,
    });
  });
  return columns;
}
