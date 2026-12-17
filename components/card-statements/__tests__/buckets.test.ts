import { reconcile } from '@/lib/card-statements/matching';
import {
  expense,
  line,
  statement,
} from '@/lib/card-statements/__tests__/factory';
import { amountsByBucket, bucketOf, groupLines, totalDue } from '../buckets';

// Valores capturados con el comportamiento que ya tenía la conciliación para
// un gasto en efectivo: se queda en "En otra tarjeta" y en el grupo
// "Los pusiste en otra tarjeta".
describe('un gasto en efectivo en el extracto', () => {
  const e = statement([
    line({ description: 'Panadería Aurora', amount: 50_000 }),
    line({ description: 'Librería Faro', amount: 30_000, date: '2026-11-12' }),
  ]);
  const cash = expense({
    description: 'Panadería Aurora',
    amount: 50_000,
    method: 'cash',
    creditCardId: null,
  });
  const paid = expense({
    description: 'Librería Faro',
    amount: 30_000,
    date: '2026-11-12',
  });
  const result = reconcile({
    statements: [e],
    expenses: [cash, paid],
    historyStart: '2026-01-01',
    decisions: [],
  });

  it('cae en la parte "En otra tarjeta"', () => {
    expect(result.lines.map((l) => [l.line.description, bucketOf(l)])).toEqual([
      ['Panadería Aurora', 'card'],
      ['Librería Faro', 'matches'],
    ]);
  });

  it('cae en el grupo de gastos puestos en otra tarjeta', () => {
    const g = groupLines(result);
    expect(g.wrongCard.map((l) => l.line.description)).toEqual([
      'Panadería Aurora',
    ]);
    expect(g.wrongCard[0].expenses).toEqual([cash]);
    expect(g.matching.map((l) => l.line.description)).toEqual([
      'Librería Faro',
    ]);
    expect(g.toConfirm).toEqual([]);
    expect(g.unregistered).toEqual([]);
  });

  it('pone sus montos en la misma parte', () => {
    expect([...amountsByBucket(result.lines)]).toEqual([
      ['card', 50_000],
      ['matches', 30_000],
    ]);
    expect(totalDue(groupLines(result).wrongCard)).toBe(50_000);
  });
});
