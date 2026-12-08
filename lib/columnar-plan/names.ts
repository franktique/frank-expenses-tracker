import { COLUMNAR_LIMITS } from '@/types/columnar-plan';

export type NameKind = 'plan' | 'row' | 'subgroup';

export type NameValidation =
  | { ok: true; name: string }
  | { ok: false; reason: 'empty' | 'too_long' };

export function normalizeName(s: string): string {
  return s.trim().replace(/\s+/g, ' ').toLocaleLowerCase('es');
}

export function validateName(kind: NameKind, s: string): NameValidation {
  const name = s.trim();
  if (name === '') return { ok: false, reason: 'empty' };
  const max =
    kind === 'plan' ? COLUMNAR_LIMITS.PLAN_NAME_MAX : COLUMNAR_LIMITS.NAME_MAX;
  if (name.length > max) return { ok: false, reason: 'too_long' };
  return { ok: true, name };
}

export function proposeCopyName(
  base: string,
  existingNames: Iterable<string>
): string {
  const taken = new Set(Array.from(existingNames, normalizeName));
  const trimmed = base.trim();
  for (let n = 1; ; n++) {
    const suffix = n === 1 ? ' (copia)' : ` (copia ${n})`;
    const room = COLUMNAR_LIMITS.PLAN_NAME_MAX - suffix.length;
    const candidate = `${trimmed.slice(0, room).trimEnd()}${suffix}`;
    if (!taken.has(normalizeName(candidate))) return candidate;
  }
}
