import { BUSINESS_PROJECTION_LIMITS } from '@/types/business-projections';

const COPY_SUFFIX = ' (copia)';

interface SegmenterLike {
  segment(input: string): Iterable<{ segment: string }>;
}
type SegmenterConstructor = new (
  locale: string,
  options: { granularity: 'grapheme' }
) => SegmenterLike;

function graphemes(text: string): string[] {
  const Segmenter = (Intl as unknown as { Segmenter?: SegmenterConstructor })
    .Segmenter;
  if (Segmenter) {
    const segmenter = new Segmenter('es', { granularity: 'grapheme' });
    return Array.from(segmenter.segment(text), (part) => part.segment);
  }
  return Array.from(text);
}

/** User-visible characters of the trimmed text (emoji and accents count 1). */
export function graphemeLength(text: string): number {
  return graphemes(text.trim()).length;
}

function normalize(name: string): string {
  return name.trim().toLocaleLowerCase('es');
}

/**
 * "<base> (copia)". If it does not fit, the base is cut by graphemes and the
 * suffix is kept whole. Copies are not numbered nor made unique.
 */
export function copyName(
  name: string,
  max: number = BUSINESS_PROJECTION_LIMITS.SCENARIO_NAME_MAX
): string {
  const base = graphemes(name.trim());
  const room = max - graphemes(COPY_SUFFIX).length;
  return `${base.slice(0, Math.max(room, 0)).join('')}${COPY_SUFFIX}`;
}

/** "Flujo N" with the smallest N not used by `existing`. */
export function nextStreamName(existing: string[]): string {
  const used = new Set(existing.map(normalize));
  let n = 1;
  while (used.has(normalize(`Flujo ${n}`))) {
    n += 1;
  }
  return `Flujo ${n}`;
}

/** Empty names are never duplicates. */
export function isDuplicateName(name: string, others: string[]): boolean {
  const key = normalize(name);
  return key !== '' && others.some((other) => normalize(other) === key);
}

/** Indexes of every stream sharing its name with another one. */
export function findDuplicateIndexes(names: string[]): number[] {
  return names.reduce<number[]>((found, name, index) => {
    const others = names.filter((_, i) => i !== index);
    if (isDuplicateName(name, others)) {
      found.push(index);
    }
    return found;
  }, []);
}
