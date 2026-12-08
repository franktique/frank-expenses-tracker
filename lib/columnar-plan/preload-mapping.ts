import {
  COLUMNAR_LIMITS,
  type ColumnarRow,
  type MonthKey,
} from '@/types/columnar-plan';
import { parseDecimalToCents } from './money';
import { normalizeName } from './names';
import type { CellChangeRecord } from './undo-stack';

export const MAIN_INCOME_NAME = 'Ingreso principal';

export type PreloadMode = 'replace' | 'fillEmpty';

/** Fuente ya normalizada; los montos están en centavos. */
export interface PreloadSource {
  categories: { categoryId: string; categoryName: string; amount: number }[];
  incomes: { name: string; amount: number }[];
}

/** Respuesta de `GET …/preload-source` (montos decimales como string). */
export interface PreloadSourceResponse {
  categories: { categoryId: string; categoryName: string; amount: string }[];
  incomes: { name: string; amount: string }[];
}

export type PreloadTarget =
  | { kind: 'existing'; rowId: string; name: string; hidden: boolean }
  | { kind: 'new'; name: string; categoryId?: string };

export interface PreloadPreviewItem {
  key: string;
  section: 'income' | 'expense';
  sourceLabel: string;
  amount: number;
  target: PreloadTarget;
  include: boolean;
}

export interface PreloadPreview {
  items: PreloadPreviewItem[];
}

export type PreloadCreateRow =
  | { id: string; section: 'income'; name: string }
  | { id: string; section: 'expense'; categoryId: string; name: string };

export interface PreloadChanges {
  changes: CellChangeRecord[];
  createRows: PreloadCreateRow[];
}

export function parsePreloadSource(r: PreloadSourceResponse): PreloadSource {
  const cents = (s: string) => parseDecimalToCents(s) ?? 0;
  return {
    categories: r.categories.map((c) => ({ ...c, amount: cents(c.amount) })),
    incomes: r.incomes.map((i) => ({ ...i, amount: cents(i.amount) })),
  };
}

function clampName(name: string): string {
  const clean = name.trim().replace(/\s+/g, ' ');
  return (clean || 'Ingreso').slice(0, COLUMNAR_LIMITS.NAME_MAX);
}

function existing(row: ColumnarRow): PreloadTarget {
  return {
    kind: 'existing',
    rowId: row.id,
    name: row.name,
    hidden: row.isHidden,
  };
}

/**
 * Empareja la fuente con las filas del plan (R12). Los ingresos se unen por
 * nombre normalizado (los repetidos se suman) y las categorías por
 * `categoryId`. Lo que no tiene destino es "fila nueva", salvo que valga 0.
 */
export function buildPreloadPreview(
  source: PreloadSource,
  planRows: readonly ColumnarRow[],
  options: { groupIncomes?: boolean }
): PreloadPreview {
  const items: PreloadPreviewItem[] = [];

  const incomeRows = planRows
    .filter((r) => r.section === 'income')
    .sort((a, b) => a.displayOrder - b.displayOrder);

  if (options.groupIncomes) {
    const total = source.incomes.reduce((s, i) => s + i.amount, 0);
    if (source.incomes.length > 0) {
      const first = incomeRows[0];
      if (first || total !== 0) {
        items.push({
          key: 'income:group',
          section: 'income',
          sourceLabel: `Todos los ingresos (${source.incomes.length})`,
          amount: total,
          target: first
            ? existing(first)
            : { kind: 'new', name: MAIN_INCOME_NAME },
          include: true,
        });
      }
    }
  } else {
    const byName = new Map<
      string,
      { label: string; amount: number; display: string }
    >();
    for (const inc of source.incomes) {
      const key = normalizeName(inc.name);
      const prev = byName.get(key);
      if (prev) prev.amount += inc.amount;
      else
        byName.set(key, {
          label: inc.name.trim(),
          amount: inc.amount,
          display: clampName(inc.name),
        });
    }
    const rowByName = new Map(
      incomeRows.map((r) => [normalizeName(r.name), r])
    );
    Array.from(byName.entries()).forEach(([key, inc]) => {
      const row = rowByName.get(key);
      if (!row && inc.amount === 0) return;
      items.push({
        key: `income:${key}`,
        section: 'income',
        sourceLabel: inc.label,
        amount: inc.amount,
        target: row ? existing(row) : { kind: 'new', name: inc.display },
        include: true,
      });
    });
  }

  const rowByCategory = new Map(
    planRows
      .filter((r) => r.section === 'expense' && r.categoryId)
      .map((r) => [r.categoryId as string, r])
  );
  const seenCategories = new Set<string>();
  for (const cat of source.categories) {
    if (seenCategories.has(cat.categoryId)) continue;
    seenCategories.add(cat.categoryId);
    const row = rowByCategory.get(cat.categoryId);
    if (!row && cat.amount === 0) continue;
    items.push({
      key: `expense:${cat.categoryId}`,
      section: 'expense',
      sourceLabel: cat.categoryName,
      amount: cat.amount,
      target: row
        ? existing(row)
        : {
            kind: 'new',
            name: cat.categoryName,
            categoryId: cat.categoryId,
          },
      include: true,
    });
  }
  return { items };
}

export function setItemIncluded(
  preview: PreloadPreview,
  key: string,
  include: boolean
): PreloadPreview {
  return {
    items: preview.items.map((i) => (i.key === key ? { ...i, include } : i)),
  };
}

/** Filas nuevas que se crearán (solo las marcadas). */
export function countNewRows(preview: PreloadPreview): number {
  return preview.items.filter((i) => i.include && i.target.kind === 'new')
    .length;
}

/**
 * Filas de Ingresos/Gastos del plan sin correspondencia en la vista previa
 * (Ahorros no se toca). Un destino desmarcado sigue contando como emparejado.
 */
function unmatchedRows(
  preview: PreloadPreview,
  planRows: readonly ColumnarRow[]
): ColumnarRow[] {
  const matched = new Set<string>();
  for (const item of preview.items) {
    if (item.target.kind === 'existing') matched.add(item.target.rowId);
  }
  return planRows.filter(
    (r) =>
      (r.section === 'income' || r.section === 'expense') && !matched.has(r.id)
  );
}

/** Filas que el modo "Reemplazar todo" dejará en 0 por no venir en el origen. */
export function countUnmatchedRows(
  preview: PreloadPreview,
  planRows: readonly ColumnarRow[]
): number {
  return unmatchedRows(preview, planRows).length;
}

const cellValue = (
  cells: ReadonlyMap<string, number>,
  rowId: string,
  mk: number
) => cells.get(`${rowId}:${mk}`) ?? 0;

function pushCell(
  out: CellChangeRecord[],
  rowId: string,
  monthKey: MonthKey,
  before: number,
  after: number,
  mode: PreloadMode
) {
  if (before === after) return;
  if (mode === 'fillEmpty' && before !== 0) return;
  out.push({ rowId, monthKey, before, after });
}

/**
 * Cambios de celdas y filas a crear. Las filas ocultas se escriben igual
 * (FR-007a) y sin des-ocultarse; Ahorros nunca se toca.
 */
export function buildPreloadChanges(
  preview: PreloadPreview,
  months: readonly MonthKey[],
  mode: PreloadMode,
  cells: ReadonlyMap<string, number>,
  newId: () => string = () => crypto.randomUUID(),
  planRows: readonly ColumnarRow[] = []
): PreloadChanges {
  const changes: CellChangeRecord[] = [];
  const createRows: PreloadCreateRow[] = [];
  for (const item of preview.items) {
    if (!item.include) continue;
    let rowId: string;
    if (item.target.kind === 'existing') {
      rowId = item.target.rowId;
    } else {
      rowId = newId();
      createRows.push(
        item.section === 'income'
          ? { id: rowId, section: 'income', name: item.target.name }
          : {
              id: rowId,
              section: 'expense',
              categoryId: item.target.categoryId as string,
              name: item.target.name,
            }
      );
    }
    for (const mk of months) {
      pushCell(
        changes,
        rowId,
        mk,
        cellValue(cells, rowId, mk),
        item.amount,
        mode
      );
    }
  }
  if (mode === 'replace') {
    for (const r of unmatchedRows(preview, planRows)) {
      for (const mk of months) {
        pushCell(changes, r.id, mk, cellValue(cells, r.id, mk), 0, mode);
      }
    }
  }
  return { changes, createRows };
}

/** "Otro mes del mismo plan": copia en memoria todas las filas (FR-007a). */
export function buildMonthCopyChanges(
  sourceMonthKey: MonthKey,
  targetMonthKeys: readonly MonthKey[],
  allRowIds: readonly string[],
  cells: ReadonlyMap<string, number>,
  mode: PreloadMode
): CellChangeRecord[] {
  const out: CellChangeRecord[] = [];
  for (const mk of targetMonthKeys) {
    if (mk === sourceMonthKey) continue;
    for (const rowId of allRowIds) {
      pushCell(
        out,
        rowId,
        mk,
        cellValue(cells, rowId, mk),
        cellValue(cells, rowId, sourceMonthKey),
        mode
      );
    }
  }
  return out;
}
