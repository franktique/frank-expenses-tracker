import { amountsByBucket } from '@/components/card-statements/buckets';
import {
  disputeLabel,
  disputeMessage,
} from '@/components/card-statements/dispute';
import { reconcile, isPending } from '../matching';
import { totalUnresolved } from '@/components/card-statements/buckets';
import { groupLines } from '@/components/card-statements/buckets';
import { dueByCategory } from '../links';
import { statement, expense, line } from './factory';

const run = (lines: ReturnType<typeof line>[], expenses = [expense()]) => {
  const e = statement(lines);
  return {
    e,
    ls: reconcile({
      statements: [e],
      expenses,
      historyStart: '2026-01-01',
      decisions: [],
    }).lines,
  };
};

it('las partes suman lo que cobra el banco y las dudas suman el titular', () => {
  const { ls } = run(
    [line()],
    [expense({ amount: Math.round(line().amount * 0.9) })]
  );
  expect(ls[0].verdict).toBe('different_amount');
  const m = amountsByBucket(ls);
  expect(Array.from(m.values()).reduce((a, b) => a + b, 0)).toBe(
    ls[0].amountDue
  );
  expect(m.get('amount')).toBe(totalUnresolved(ls.filter(isPending)));
});

it('un doble cobro no se reclama como desconocido', () => {
  const { e, ls } = run([line({ key: 'a' }), line({ key: 'b' })]);
  const double = ls.find((l) => l.verdict === 'suspicious')!;
  expect(disputeLabel(double)).toBe('Me cobraron de más');
  expect(disputeMessage([double], e)).not.toMatch(/reconozco/i);
});

it('un cobro sin gasto sí se reclama como desconocido', () => {
  const { e, ls } = run([line()], []);
  expect(disputeLabel(ls[0])).toBe('No lo reconozco');
  expect(disputeMessage(ls, e)).toMatch(/No reconozco/);
});

it('un cobro nuevo del banco cae en un solo grupo y se puede reclamar', () => {
  const e = statement([
    line({ type: 'fee', fee: 'other', description: 'Cargo raro' }),
  ]);
  const result = reconcile({
    statements: [e],
    expenses: [],
    historyStart: '2026-01-01',
    decisions: [],
    previous: { [e.id]: [[]] },
  });
  const g = groupLines(result);
  expect(g.newFees).toHaveLength(1);
  expect(g.bank).toEqual([]);
  expect(amountsByBucket(result.lines).get('alert')).toBe(50_000);
  expect(disputeMessage(result.lines, e)).toMatch(/No autoricé/);
});

it('dos tarjetas con la misma categoría suman lo que hay que pagar', () => {
  const card = (paymentCategoryId: string | null, minimumPayment: number) =>
    statement([], { paymentCategoryId, minimumPayment });
  const all = [card('k1', 100), card('k1', 50), card('k2', 7), card(null, 9)];
  expect(dueByCategory(all, 'k1')).toEqual({ cards: 2, total: 150 });
  expect(dueByCategory(all, 'k2')).toEqual({ cards: 1, total: 7 });
  expect(dueByCategory(all, null)).toEqual({ cards: 0, total: 0 });
});
