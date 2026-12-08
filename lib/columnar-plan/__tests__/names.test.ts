/**
 * @jest-environment node
 */
import { normalizeName, proposeCopyName, validateName } from '../names';

describe('normalizeName', () => {
  it('recorta, colapsa espacios y pasa a minúsculas es', () => {
    expect(normalizeName('  Plan   ÁNIMO  2027 ')).toBe('plan ánimo 2027');
  });
});

describe('validateName', () => {
  it('plan: 1–80', () => {
    expect(validateName('plan', 'a').ok).toBe(true);
    expect(validateName('plan', 'a'.repeat(80)).ok).toBe(true);
    expect(validateName('plan', 'a'.repeat(81)).ok).toBe(false);
  });
  it('concepto y subgrupo: 1–60', () => {
    for (const kind of ['row', 'subgroup'] as const) {
      expect(validateName(kind, 'a'.repeat(60)).ok).toBe(true);
      expect(validateName(kind, 'a'.repeat(61)).ok).toBe(false);
    }
  });
  it('solo espacios = vacío', () => {
    const r = validateName('plan', '    ');
    expect(r.ok).toBe(false);
    expect(r).toMatchObject({ reason: 'empty' });
    expect(validateName('row', '')).toMatchObject({ ok: false });
  });
  it('devuelve el nombre recortado', () => {
    expect(validateName('row', '  Sueldo  ')).toEqual({
      ok: true,
      name: 'Sueldo',
    });
  });
});

describe('proposeCopyName', () => {
  it('(copia), (copia 2), (copia 3)…', () => {
    expect(proposeCopyName('Plan', [])).toBe('Plan (copia)');
    expect(proposeCopyName('Plan', ['Plan (copia)'])).toBe('Plan (copia 2)');
    expect(proposeCopyName('Plan', ['plan (COPIA)', 'Plan (copia 2)'])).toBe(
      'Plan (copia 3)'
    );
  });
  it('recorta la base para no pasar de 80', () => {
    const base = 'x'.repeat(80);
    const r = proposeCopyName(base, []);
    expect(r.length).toBeLessThanOrEqual(80);
    expect(r.endsWith(' (copia)')).toBe(true);
    const r2 = proposeCopyName(base, [r]);
    expect(r2.length).toBeLessThanOrEqual(80);
    expect(r2.endsWith(' (copia 2)')).toBe(true);
  });
});
