import {
  emptyUndoStack,
  pruneUndoStack,
  push,
  redo,
  undo,
  type UndoStep,
} from '../undo-stack';

const step = (label: string, n = 1): UndoStep => ({
  label,
  changes: Array.from({ length: n }, (_, i) => ({
    rowId: 'r1',
    monthKey: 100 + i,
    paymentType: 'debit' as const,
    before: i,
    after: i + 10,
  })),
});

describe('undo-stack (R11)', () => {
  it('tope de 20 pasos: descarta el más antiguo', () => {
    let s = emptyUndoStack();
    for (let i = 0; i < 25; i++) s = push(s, step(`p${i}`));
    expect(s.past).toHaveLength(20);
    expect(s.past[0].label).toBe('p5');
    expect(s.past[19].label).toBe('p24');
  });

  it('push vacía rehacer', () => {
    let s = push(emptyUndoStack(), step('a'));
    s = undo(s).stack;
    expect(s.future).toHaveLength(1);
    s = push(s, step('b'));
    expect(s.future).toHaveLength(0);
  });

  it('push ignora pasos sin cambios', () => {
    expect(push(emptyUndoStack(), step('x', 0)).past).toHaveLength(0);
  });

  it('undo devuelve los cambios con before como valor a aplicar; redo con after', () => {
    const s0 = push(emptyUndoStack(), step('a', 2));
    const u = undo(s0);
    expect(u.apply).toEqual([
      { rowId: 'r1', monthKey: 100, paymentType: 'debit', amount: 0 },
      { rowId: 'r1', monthKey: 101, paymentType: 'debit', amount: 1 },
    ]);
    expect(u.stack.past).toHaveLength(0);
    const r = redo(u.stack);
    expect(r.apply).toEqual([
      { rowId: 'r1', monthKey: 100, paymentType: 'debit', amount: 10 },
      { rowId: 'r1', monthKey: 101, paymentType: 'debit', amount: 11 },
    ]);
    expect(r.stack.past).toHaveLength(1);
    expect(r.stack.future).toHaveLength(0);
  });

  it('undo/redo sobre pila vacía no hace nada', () => {
    const s = emptyUndoStack();
    expect(undo(s).apply).toBeNull();
    expect(redo(s).apply).toBeNull();
    expect(undo(s).stack).toBe(s);
  });

  it('pruneUndoStack elimina cambios de filas/meses inexistentes y descarta pasos vacíos', () => {
    let s = emptyUndoStack();
    s = push(s, {
      label: 'mixto',
      changes: [
        {
          rowId: 'r1',
          monthKey: 100,
          paymentType: 'debit',
          before: 0,
          after: 1,
        },
        {
          rowId: 'gone',
          monthKey: 100,
          paymentType: 'debit',
          before: 0,
          after: 1,
        },
        {
          rowId: 'r1',
          monthKey: 999,
          paymentType: 'debit',
          before: 0,
          after: 1,
        },
      ],
    });
    s = push(s, {
      label: 'solo-borrada',
      changes: [
        {
          rowId: 'gone',
          monthKey: 100,
          paymentType: 'debit',
          before: 0,
          after: 1,
        },
      ],
    });
    s = push(s, step('futuro'));
    s = undo(s).stack; // 'futuro' pasa a rehacer
    const pruned = pruneUndoStack(s, new Set(['r1']), {
      startMonthKey: 100,
      monthCount: 3,
    });
    expect(pruned.past).toHaveLength(1);
    expect(pruned.past[0].label).toBe('mixto');
    expect(pruned.past[0].changes).toEqual([
      { rowId: 'r1', monthKey: 100, paymentType: 'debit', before: 0, after: 1 },
    ]);
    expect(pruned.future).toHaveLength(1);
  });

  it('guarda y reaplica un registro por tipo de pago de la misma fila y mes', () => {
    const s0 = push(emptyUndoStack(), {
      label: 'ambos',
      changes: [
        {
          rowId: 'r1',
          monthKey: 100,
          paymentType: 'debit',
          before: 1,
          after: 2,
        },
        {
          rowId: 'r1',
          monthKey: 100,
          paymentType: 'credit',
          before: 3,
          after: 4,
        },
      ],
    });
    const u = undo(s0);
    expect(u.apply).toEqual([
      { rowId: 'r1', monthKey: 100, paymentType: 'debit', amount: 1 },
      { rowId: 'r1', monthKey: 100, paymentType: 'credit', amount: 3 },
    ]);
    expect(redo(u.stack).apply).toEqual([
      { rowId: 'r1', monthKey: 100, paymentType: 'debit', amount: 2 },
      { rowId: 'r1', monthKey: 100, paymentType: 'credit', amount: 4 },
    ]);
  });

  it('pruneUndoStack poda por fila y mes, conservando ambos tipos de pago', () => {
    const s = push(emptyUndoStack(), {
      label: 'ambos',
      changes: [
        {
          rowId: 'r1',
          monthKey: 100,
          paymentType: 'debit',
          before: 0,
          after: 1,
        },
        {
          rowId: 'r1',
          monthKey: 100,
          paymentType: 'credit',
          before: 0,
          after: 2,
        },
        {
          rowId: 'r1',
          monthKey: 999,
          paymentType: 'credit',
          before: 0,
          after: 3,
        },
      ],
    });
    const pruned = pruneUndoStack(s, new Set(['r1']), {
      startMonthKey: 100,
      monthCount: 3,
    });
    expect(pruned.past[0].changes).toEqual([
      { rowId: 'r1', monthKey: 100, paymentType: 'debit', before: 0, after: 1 },
      {
        rowId: 'r1',
        monthKey: 100,
        paymentType: 'credit',
        before: 0,
        after: 2,
      },
    ]);
  });
});
