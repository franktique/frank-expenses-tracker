/**
 * Positions of every maximum above zero. Values are pesos already rounded;
 * `null` does not compete.
 */
export function highlightedIndexes(values: (number | null)[]): number[] {
  const max = values.reduce<number>(
    (best, value) => (value !== null && value > best ? value : best),
    0
  );
  if (max === 0) return [];
  return values.flatMap((value, index) => (value === max ? [index] : []));
}

export function joinNames(names: string[]): string {
  if (names.length < 2) return names.join('');
  return `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}`;
}
