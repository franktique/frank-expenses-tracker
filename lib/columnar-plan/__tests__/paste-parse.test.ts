/**
 * @jest-environment node
 */
import {
  parseClipboardBlock,
  parsePastedAmount,
  planPaste,
} from '../paste-parse';
import { buildPositions } from '../grid-positions';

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

describe('planPaste', () => {
  const expense = (id: string) => ({ id, section: 'expense' as const });
  const income = (id: string) => ({ id, section: 'income' as const });
  const rows = [expense('r1'), expense('r2'), income('r3')];
  const months = [100, 101, 102];
  const split = buildPositions(months, 'split');
  const totalView = buildPositions(months, 'total');
  const cells = new Map<string, number>([['r1:100:debit', 5000]]);
  const anchor = { rowId: 'r1', monthKey: 100, slot: 'debit' as const };

  it('un bloque 2×4 en Débito ene cae en D ene, C ene, D feb, C feb', () => {
    const r = planPaste(
      [
        ['1.500', '2.000', '3.000', '4.000'],
        ['3', '4', '5', '6'],
      ],
      anchor,
      rows,
      split,
      { cells, paymentView: 'split' }
    );
    expect(r).toEqual({
      pasted: 8,
      skipped: 0,
      skippedHiddenOrCollapsed: false,
      changes: [
        {
          rowId: 'r1',
          monthKey: 100,
          paymentType: 'debit',
          before: 5000,
          after: 150000,
        },
        {
          rowId: 'r1',
          monthKey: 100,
          paymentType: 'credit',
          before: 0,
          after: 200000,
        },
        {
          rowId: 'r1',
          monthKey: 101,
          paymentType: 'debit',
          before: 0,
          after: 300000,
        },
        {
          rowId: 'r1',
          monthKey: 101,
          paymentType: 'credit',
          before: 0,
          after: 400000,
        },
        {
          rowId: 'r2',
          monthKey: 100,
          paymentType: 'debit',
          before: 0,
          after: 300,
        },
        {
          rowId: 'r2',
          monthKey: 100,
          paymentType: 'credit',
          before: 0,
          after: 400,
        },
        {
          rowId: 'r2',
          monthKey: 101,
          paymentType: 'debit',
          before: 0,
          after: 500,
        },
        {
          rowId: 'r2',
          monthKey: 101,
          paymentType: 'credit',
          before: 0,
          after: 600,
        },
      ],
    });
  });

  it('descarta y cuenta el Crédito de una fila de ingreso', () => {
    const r = planPaste(
      [['1', '2', '3']],
      { rowId: 'r3', monthKey: 100, slot: 'debit' },
      rows,
      split,
      { cells, paymentView: 'split' }
    );
    expect(r).toEqual({
      pasted: 2,
      skipped: 1,
      skippedHiddenOrCollapsed: false,
      changes: [
        {
          rowId: 'r3',
          monthKey: 100,
          paymentType: 'debit',
          before: 0,
          after: 100,
        },
        {
          rowId: 'r3',
          monthKey: 101,
          paymentType: 'debit',
          before: 0,
          after: 300,
        },
      ],
    });
  });

  it('en vista total descarta los totales de gasto y escribe los ingresos', () => {
    const r = planPaste(
      [['1', '2'], ['3'], ['4', '5']],
      { rowId: 'r1', monthKey: 100, slot: 'total' },
      rows,
      totalView,
      { cells, paymentView: 'total' }
    );
    expect(r).toEqual({
      pasted: 2,
      skipped: 3,
      skippedHiddenOrCollapsed: false,
      changes: [
        {
          rowId: 'r3',
          monthKey: 100,
          paymentType: 'debit',
          before: 0,
          after: 400,
        },
        {
          rowId: 'r3',
          monthKey: 101,
          paymentType: 'debit',
          before: 0,
          after: 500,
        },
      ],
    });
  });

  it('descarta lo que excede las posiciones restantes', () => {
    const r = planPaste(
      [['1', '2', '3', '4', '5']],
      { rowId: 'r1', monthKey: 102, slot: 'debit' },
      rows,
      split,
      { cells, paymentView: 'split' }
    );
    expect(r.pasted).toBe(2);
    expect(r.skipped).toBe(3);
    expect(r.changes.map((c) => [c.monthKey, c.paymentType])).toEqual([
      [102, 'debit'],
      [102, 'credit'],
    ]);
  });

  it('no mapea meses de años colapsados ni subcolumnas ocultas', () => {
    const visible = buildPositions([100, 102], 'split');
    const r = planPaste([['1', '2', '3']], anchor, rows, visible, {
      cells,
      paymentView: 'split',
    });
    expect(r.changes.map((c) => [c.monthKey, c.paymentType])).toEqual([
      [100, 'debit'],
      [100, 'credit'],
      [102, 'debit'],
    ]);
  });

  it('las celdas vacías no sobrescriben ni cuentan como omitidas', () => {
    const r = planPaste([['', '7']], anchor, rows, split, {
      cells,
      paymentView: 'split',
    });
    expect(r).toEqual({
      pasted: 1,
      skipped: 0,
      skippedHiddenOrCollapsed: false,
      changes: [
        {
          rowId: 'r1',
          monthKey: 100,
          paymentType: 'credit',
          before: 0,
          after: 700,
        },
      ],
    });
  });

  it('valores inválidos se omiten', () => {
    const r = planPaste([['abc', '-5', '1']], anchor, rows, split, {
      cells,
      paymentView: 'split',
    });
    expect(r.pasted).toBe(1);
    expect(r.skipped).toBe(2);
  });

  it('salta filas ocultas: solo avanza por las visibles y avisa', () => {
    const visibleRows = [rows[0], rows[2]];
    const r = planPaste([['1'], ['2']], anchor, visibleRows, split, {
      cells,
      paymentView: 'split',
      allRowIds: ['r1', 'r2', 'r3'],
    });
    expect(r.changes.map((c) => c.rowId)).toEqual(['r1', 'r3']);
    expect(r.skippedHiddenOrCollapsed).toBe(true);
  });

  it('si el valor no cambia no genera cambio pero cuenta como pegada', () => {
    const r = planPaste([['50']], anchor, rows, split, {
      cells,
      paymentView: 'split',
    });
    expect(r).toEqual({
      pasted: 1,
      skipped: 0,
      skippedHiddenOrCollapsed: false,
      changes: [],
    });
  });

  it('ancla fuera de la grilla no pega nada', () => {
    const r = planPaste(
      [['1']],
      { rowId: 'zz', monthKey: 100, slot: 'debit' },
      rows,
      split,
      { cells, paymentView: 'split' }
    );
    expect(r).toEqual({
      pasted: 0,
      skipped: 0,
      skippedHiddenOrCollapsed: false,
      changes: [],
    });
  });
});

describe('montos negativos (retiros de ahorro)', () => {
  it.each([
    ['-500', -50000],
    ['- $ 1.250.000,50', -125000050],
    ['$ -500', -50000],
    ['(500)', -50000],
    ['-0', 0],
    ['500', 50000],
  ])('con allowNegative, %s es válido', (input, cents) => {
    expect(parsePastedAmount(input, { allowNegative: true })).toEqual(
      ok(cents)
    );
  });

  it.each([
    ['-', 'invalid'],
    ['()', 'invalid'],
    ['--5', 'invalid'],
    ['-(5)', 'invalid'],
    ['-1,234', 'decimals'],
    ['-1.000.000.000.000', 'max'],
  ])('con allowNegative, %s es inválido (%s)', (input, reason) => {
    expect(parsePastedAmount(input, { allowNegative: true })).toEqual(
      bad(reason)
    );
  });

  it('planPaste los aplica en ahorros y los omite en ingresos y gastos', () => {
    const r = planPaste(
      [['-100'], ['-200'], ['-300']],
      { rowId: 'i', monthKey: 100, slot: 'debit' },
      [
        { id: 'i', section: 'income' },
        { id: 'e', section: 'expense' },
        { id: 's', section: 'saving' },
      ],
      buildPositions([100], 'split'),
      { cells: new Map(), paymentView: 'split' }
    );
    expect(r).toEqual({
      pasted: 1,
      skipped: 2,
      skippedHiddenOrCollapsed: false,
      changes: [
        {
          rowId: 's',
          monthKey: 100,
          paymentType: 'debit',
          before: 0,
          after: -30000,
        },
      ],
    });
  });
});
