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
