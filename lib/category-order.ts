/** Orden de una categoría que no tiene uno propio. */
export const DEFAULT_CATEGORY_SORT_ORDER = 50;
export const MIN_CATEGORY_SORT_ORDER = 0;
export const MAX_CATEGORY_SORT_ORDER = 999;

export interface SortableCategory {
  name: string;
  sortOrder?: number | null;
}

/** Menor orden primero; con el mismo orden, alfabético en español. */
export function compareCategories(
  a: SortableCategory,
  b: SortableCategory
): number {
  return (
    (a.sortOrder ?? DEFAULT_CATEGORY_SORT_ORDER) -
      (b.sortOrder ?? DEFAULT_CATEGORY_SORT_ORDER) ||
    a.name.localeCompare(b.name, 'es', { sensitivity: 'base' })
  );
}

/** Texto del campo → entero dentro del rango, o `null` si no es válido. */
export function parseCategorySortOrder(text: string): number | null {
  if (!/^\d{1,3}$/.test(text.trim())) return null;
  return Number(text);
}

/**
 * Tramos de filas consecutivas (dos o más) con el mismo orden, indexados por
 * la categoría que cierra cada tramo. El orden por defecto nunca agrupa, y un
 * único tramo que abarca toda la lista se omite porque repetiría el total.
 */
export function getSortOrderGroups<
  T extends { category_id: string; sort_order?: number | null },
>(items: T[]): Map<string, T[]> {
  const runs: T[][] = [];
  let previous: number | undefined;
  for (const item of items) {
    const order = item.sort_order ?? DEFAULT_CATEGORY_SORT_ORDER;
    if (order === previous) runs[runs.length - 1].push(item);
    else runs.push([item]);
    previous = order;
  }
  if (runs.length < 2) return new Map();
  return new Map(
    runs
      .filter(
        (run) =>
          run.length > 1 &&
          (run[0].sort_order ?? DEFAULT_CATEGORY_SORT_ORDER) !==
            DEFAULT_CATEGORY_SORT_ORDER
      )
      .map((run) => [run[run.length - 1].category_id, run])
  );
}

export function getSubtotalLabel(
  group: { sort_order?: number | null }[]
): string {
  return `Subtotal (orden ${group[0].sort_order})`;
}
