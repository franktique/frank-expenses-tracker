import type { CategoryRef } from '@/types/weekday-expenses';

const fold = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** By name, keeping those that contain `query` whatever its case or accents. */
export function searchCategories(
  categories: CategoryRef[],
  query: string
): CategoryRef[] {
  const wanted = fold(query.trim());
  return categories
    .filter((category) => fold(category.name).includes(wanted))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'));
}

export function summarizeExclusion(count: number): string {
  if (count === 0) return 'Excluir categorías';
  return count === 1 ? '1 categoría excluida' : `${count} categorías excluidas`;
}

export function toggleExclusion(
  ids: string[],
  id: string,
  excluded: boolean
): string[] {
  const others = ids.filter((other) => other !== id);
  return excluded ? [...others, id] : others;
}
