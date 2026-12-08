/**
 * @jest-environment node
 */
import {
  parseClipboardBlock,
  parsePastedAmount,
  planPaste,
} from '../paste-parse';

const ok = (cents: number) => ({ ok: true, cents });
const bad = (reason: string) => ({ ok: false, reason });

describe('parsePastedAmount (R6, 18 casos)', () => {
  const valid: [string, number][] = [
    ['1.500', 150000],
    ['1,500', 150],
    ['1,5', 150],
    ['1,50', 150],
    ['1.250.000,50', 125000050],
    ['$ 1.250.000', 125000000],
    ['1250000', 125000000],
    ['1.5', 150],
    ['1,250,000', 125000000],
    ['1,250,000.50', 125000050],
    ['0', 0],
    ['999.999.999.999', 99999999999900],
  ];
  it.each(valid)('%s es válido', (input, cents) => {
    expect(parsePastedAmount(input)).toEqual(ok(cents));
  });

  const invalid: [string, string][] = [
    ['1.234,567', 'decimals'],
    ['1,234', 'decimals'],
    ['1.50.000', 'invalid'],
    ['-500', 'negative'],
    ['(500)', 'negative'],
    ['abc', 'invalid'],
    ['12a', 'invalid'],
    ['1.000.000.000.000', 'max'],
  ];
  it.each(invalid)('%s es inválido (%s)', (input, reason) => {
    expect(parsePastedAmount(input)).toEqual(bad(reason));
  });

  it('vacío o solo espacios se salta', () => {
    expect(parsePastedAmount('')).toEqual({ empty: true });
    expect(parsePastedAmount('   ')).toEqual({ empty: true });
    expect(parsePastedAmount(' \t')).toEqual({ empty: true });
  });
});

describe('parseClipboardBlock (R6)', () => {
  it('separa filas por CRLF/LF y columnas por tabulador', () => {
    expect(parseClipboardBlock('1\t2\r\n3\t4')).toEqual({
      ok: true,
      rows: [
        ['1', '2'],
        ['3', '4'],
      ],
    });
    expect(parseClipboardBlock('a\nb')).toEqual({
      ok: true,
      rows: [['a'], ['b']],
    });
  });

  it('ignora la línea vacía final que agrega Excel, pero no las del medio', () => {
    expect(parseClipboardBlock('1\t2\r\n')).toEqual({
      ok: true,
      rows: [['1', '2']],
    });
    expect(parseClipboardBlock('1\n\n3\n')).toEqual({
      ok: true,
      rows: [['1'], [''], ['3']],
    });
  });

  it('rechaza más de 200 filas o más de 120 columnas', () => {
    const rows = Array.from({ length: 201 }, () => '1').join('\n');
    expect(parseClipboardBlock(rows)).toEqual({
      ok: false,
      reason: 'tooManyRows',
    });
    expect(parseClipboardBlock(Array(200).fill('1').join('\n')).ok).toBe(true);
    const cols = Array.from({ length: 121 }, () => '1').join('\t');
    expect(parseClipboardBlock(cols)).toEqual({
      ok: false,
      reason: 'tooManyCols',
    });
    expect(parseClipboardBlock(Array(120).fill('1').join('\t')).ok).toBe(true);
  });

  it('texto vacío no es un bloque', () => {
    expect(parseClipboardBlock('')).toEqual({ ok: true, rows: [] });
  });
});

describe('planPaste (R6)', () => {
  const rows = ['r1', 'r2', 'r3'];
  const months = [100, 101, 102];
  const cells = new Map<string, number>([['r1:100', 5000]]);
  const anchor = { rowId: 'r1', monthKey: 100 };

  it('coloca el bloque desde el ancla y devuelve before/after en centavos', () => {
    const r = planPaste(
      [
        ['1.500', '2.000'],
        ['3', '4'],
      ],
      anchor,
      rows,
      months,
      { cells }
    );
    expect(r.pasted).toBe(4);
    expect(r.skipped).toBe(0);
    expect(r.skippedHiddenOrCollapsed).toBe(false);
    expect(r.changes).toEqual([
      { rowId: 'r1', monthKey: 100, before: 5000, after: 150000 },
      { rowId: 'r1', monthKey: 101, before: 0, after: 200000 },
      { rowId: 'r2', monthKey: 100, before: 0, after: 300 },
      { rowId: 'r2', monthKey: 101, before: 0, after: 400 },
    ]);
  });

  it('las celdas vacías no sobrescriben ni cuentan como omitidas', () => {
    const r = planPaste([['', '7']], anchor, rows, months, { cells });
    expect(r.changes).toEqual([
      { rowId: 'r1', monthKey: 101, before: 0, after: 700 },
    ]);
    expect(r.pasted).toBe(1);
    expect(r.skipped).toBe(0);
  });

  it('valores inválidos se omiten', () => {
    const r = planPaste([['abc', '-5', '1']], anchor, rows, months, { cells });
    expect(r.pasted).toBe(1);
    expect(r.skipped).toBe(2);
  });

  it('descarta lo que excede la grilla sin crear meses ni filas', () => {
    const r = planPaste(
      [
        ['1', '2', '3', '4'],
        ['1', '2', '3', '4'],
        ['1', '2', '3', '4'],
        ['1', '2', '3', '4'],
      ],
      { rowId: 'r2', monthKey: 101 },
      rows,
      months,
      { cells }
    );
    // r2..r3 × 101..102 = 4 celdas
    expect(r.pasted).toBe(4);
    expect(r.skipped).toBe(12);
    expect(new Set(r.changes.map((c) => c.rowId))).toEqual(
      new Set(['r2', 'r3'])
    );
    expect(r.changes.every((c) => months.includes(c.monthKey))).toBe(true);
  });

  it('salta filas ocultas/colapsadas/de totales: solo avanza por las visibles', () => {
    // r2 existe pero no es visible
    const r = planPaste([['1'], ['2']], anchor, ['r1', 'r3'], months, {
      cells,
      allRowIds: ['r1', 'r2', 'r3'],
    });
    expect(r.changes.map((c) => c.rowId)).toEqual(['r1', 'r3']);
    expect(r.skippedHiddenOrCollapsed).toBe(true);
  });

  it('salta columnas que no son meses (p. ej. Total anual)', () => {
    // monthKeys visibles ya excluyen columnas de total
    const r = planPaste([['1', '2']], anchor, rows, [100, 102], { cells });
    expect(r.changes.map((c) => c.monthKey)).toEqual([100, 102]);
  });

  it('si el valor no cambia no genera cambio pero cuenta como pegada', () => {
    const r = planPaste([['50']], anchor, rows, months, { cells });
    expect(r.pasted).toBe(1);
    expect(r.changes).toEqual([]);
  });

  it('ancla fuera de la grilla no pega nada', () => {
    const r = planPaste([['1']], { rowId: 'zz', monthKey: 100 }, rows, months, {
      cells,
    });
    expect(r.pasted).toBe(0);
    expect(r.changes).toEqual([]);
  });
});
