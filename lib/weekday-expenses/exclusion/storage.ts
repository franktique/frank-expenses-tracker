import { MAX_EXCLUDED_CATEGORIES } from '@/lib/weekday-expenses/api-client';

/** One key for every tab and panel; the exclusions never expire. */
export const EXCLUSION_STORAGE_KEY =
  'budget-tracker-weekday-expenses:excluded-categories';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const clean = (ids: unknown[]): string[] =>
  Array.from(
    new Set(
      ids.filter((id): id is string => typeof id === 'string' && UUID.test(id))
    )
  ).slice(0, MAX_EXCLUDED_CATEGORIES);

export function parseExcludedIds(raw: string | null): string[] {
  if (raw === null) return [];
  try {
    const value = JSON.parse(raw);
    return value?.version === 1 && Array.isArray(value.categoryIds)
      ? clean(value.categoryIds)
      : [];
  } catch {
    return [];
  }
}

export function readExcludedIds(): string[] {
  try {
    return parseExcludedIds(window.localStorage.getItem(EXCLUSION_STORAGE_KEY));
  } catch {
    return [];
  }
}

export function writeExcludedIds(ids: string[]): void {
  try {
    window.localStorage.setItem(
      EXCLUSION_STORAGE_KEY,
      JSON.stringify({ version: 1, categoryIds: clean(ids) })
    );
  } catch {
    // Without storage the exclusions only last while the view is mounted.
  }
}
