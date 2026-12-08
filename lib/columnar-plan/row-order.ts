import type {
  ColumnarRow,
  ColumnarSubgroup,
  PlanSection,
} from '@/types/columnar-plan';

export interface OrderItem {
  rowId: string;
  displayOrder: number;
  subgroupId: string | null;
}

const sectionRows = (rows: ColumnarRow[], section: PlanSection) =>
  rows
    .map((row, index) => ({ row, index }))
    .filter((x) => x.row.section === section)
    .sort(
      (a, b) => a.row.displayOrder - b.row.displayOrder || a.index - b.index
    )
    .map((x) => x.row);

/**
 * Mueve una fila una posición dentro de su grupo visible (misma sección y
 * mismo subgrupo) y renumera toda la sección 0..n-1. `null` si no hay a dónde.
 */
export function moveRow(
  rows: ColumnarRow[],
  rowId: string,
  direction: 'up' | 'down'
): OrderItem[] | null {
  const target = rows.find((r) => r.id === rowId);
  if (!target) return null;
  const ordered = sectionRows(rows, target.section);
  const group = ordered.filter((r) => r.subgroupId === target.subgroupId);
  const at = group.findIndex((r) => r.id === rowId);
  const neighbor = group[at + (direction === 'up' ? -1 : 1)];
  if (!neighbor) return null;
  const a = ordered.findIndex((r) => r.id === rowId);
  const b = ordered.findIndex((r) => r.id === neighbor.id);
  [ordered[a], ordered[b]] = [ordered[b], ordered[a]];
  return ordered.map((r, i) => ({
    rowId: r.id,
    displayOrder: i,
    subgroupId: r.subgroupId,
  }));
}

/** ¿Se puede mover la fila en esa dirección? */
export function canMoveRow(
  rows: ColumnarRow[],
  rowId: string,
  direction: 'up' | 'down'
): boolean {
  return moveRow(rows, rowId, direction) !== null;
}

/** Filas de una sección en el orden de pantalla del diálogo. */
export function displayRows(
  rows: ColumnarRow[],
  subgroups: ColumnarSubgroup[],
  section: PlanSection
): ColumnarRow[] {
  const ordered = sectionRows(rows, section);
  if (section !== 'expense') return ordered;
  const bySubgroup = [...subgroups]
    .sort((a, b) => a.displayOrder - b.displayOrder)
    .flatMap((sg) => ordered.filter((r) => r.subgroupId === sg.id));
  return [...bySubgroup, ...ordered.filter((r) => !r.subgroupId)];
}
