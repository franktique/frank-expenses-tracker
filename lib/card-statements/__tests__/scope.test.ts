import { scopeToStatement } from '../scope';
import { reconcile } from '../matching';
import type { ReconciliationResponse } from '@/types/card-statements';
import { expense, line, statement } from './factory';

const first = statement([line({ description: 'Panadería Aurora' })], {
  id: 's1',
  cardIds: ['c1'],
});
const second = statement(
  [line({ description: 'Librería Central', amount: 80_000 })],
  { id: 's2', lastFour: '2222', numbers: ['2222'], creditCardId: 'c2' }
);
const bakery = expense({ id: 'g1', creditCardId: 'c1' });
const books = expense({
  id: 'g2',
  description: 'Librería Central',
  amount: 80_000,
  creditCardId: 'c2',
});
// Gasto registrado en la tarjeta 1 que el extracto no cobra.
const unbilled = expense({
  id: 'g3',
  description: 'Taxi aeropuerto',
  amount: 31_000,
  creditCardId: 'c1',
  date: '2026-11-12',
});

const result = reconcile({
  statements: [first, second],
  expenses: [bakery, books, unbilled],
  historyStart: '2026-01-01',
  decisions: [],
});

const data: ReconciliationResponse = {
  period: { id: 'p1', name: 'Diciembre 2026', month: 11, year: 2026 },
  statements: [first, second],
  result,
  cards: [
    { id: 'c1', bank: 'Nu', lastFour: '1111', active: true },
    { id: 'c2', bank: 'Nu', lastFour: '2222', active: true },
  ],
  budgets: { k1: { expected: 100_000, paid: 0 } },
  suggestions: { 's1#a': 'k1', 's2#b': 'k2' },
  otherMonths: [{ month: 10, year: 2026, count: 1 }],
  fixes: { 's1#a': 'move_card', 's2#b': 'amount' },
};

describe('scopeToStatement', () => {
  it('deja solo los cobros, sobrantes y arreglos de ese extracto', () => {
    const scoped = scopeToStatement(data, 's1');
    expect(scoped.statements).toEqual([first]);
    expect(scoped.result.lines).toEqual(
      result.lines.filter((l) => l.statementId === 's1')
    );
    expect(scoped.result.leftovers).toEqual(
      result.leftovers.filter((s) => s.statementId === 's1')
    );
    expect(scoped.result.leftovers.map((s) => s.expense.id)).toEqual(['g3']);
    expect(scoped.suggestions).toEqual({ 's1#a': 'k1' });
    expect(scoped.fixes).toEqual({ 's1#a': 'move_card' });
  });

  it('conserva los objetos de las líneas de ese extracto', () => {
    const scoped = scopeToStatement(data, 's2');
    expect(scoped.result.lines).toHaveLength(1);
    expect(scoped.result.lines[0]).toBe(
      result.lines.find((l) => l.statementId === 's2')
    );
    expect(scoped.result.lines[0].expenses).toEqual([books]);
  });

  it('no toca el período, las tarjetas, los presupuestos ni otros meses', () => {
    const scoped = scopeToStatement(data, 's1');
    expect({
      period: scoped.period,
      cards: scoped.cards,
      budgets: scoped.budgets,
      otherMonths: scoped.otherMonths,
    }).toEqual({
      period: data.period,
      cards: data.cards,
      budgets: data.budgets,
      otherMonths: data.otherMonths,
    });
  });

  it('con un id desconocido queda vacío', () => {
    const scoped = scopeToStatement(data, 'nope');
    expect(scoped.statements).toEqual([]);
    expect(scoped.result).toEqual({ lines: [], leftovers: [] });
    expect(scoped.suggestions).toEqual({});
    expect(scoped.fixes).toEqual({});
  });
});
