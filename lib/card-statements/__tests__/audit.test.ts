import { auditStateOf, auditSummary, fixKeyOf } from '../audit';
import { reconcile } from '../matching';
import { expense, line, statement } from './factory';
import type {
  FixType,
  RegisteredExpense,
  StoredDecision,
  StoredStatement,
} from '@/types/card-statements';

const run = (
  statements: StoredStatement[],
  expenses: RegisteredExpense[],
  decisions: {
    statementId: string;
    key: string;
    decision: StoredDecision;
  }[] = []
) => reconcile({ statements, expenses, historyStart: '2026-01-01', decisions });

const cash = () => expense({ method: 'cash', creditCardId: null });

describe('auditStateOf', () => {
  it('is pending for a charge that waits for the owner', () => {
    const [l] = run([statement([line()])], [cash()]).lines;
    expect(l.verdict).toBe('wrong_payment_method');
    expect(auditStateOf(l, {})).toBe('pending');
  });

  it('is ok for a charge that always matched, even with no fix', () => {
    const [l] = run([statement([line()])], [expense()]).lines;
    expect(l.verdict).toBe('matches');
    expect(auditStateOf(l, {})).toBe('ok');
  });

  it('is resolved when a fix exists and the charge no longer waits', () => {
    const [l] = run([statement([line()])], [expense()]).lines;
    expect(auditStateOf(l, { [fixKeyOf(l)]: 'to_credit' })).toBe('resolved');
  });

  it('stays pending while the fix exists but the charge still waits', () => {
    const [l] = run([statement([line()])], [cash()]).lines;
    expect(auditStateOf(l, { [fixKeyOf(l)]: 'to_credit' })).toBe('pending');
  });

  it('is ignored when the owner said the charge is correct and it does not match', () => {
    const e = statement([line()]);
    const [l] = run(
      [e],
      [],
      [{ statementId: e.id, key: e.lines[0].key, decision: 'correct' }]
    ).lines;
    expect(l.verdict).toBe('unregistered');
    expect(auditStateOf(l, {})).toBe('ignored');
  });

  it('is ok, not ignored, when the decision is on a charge that matches', () => {
    const e = statement([line()]);
    const [l] = run(
      [e],
      [expense()],
      [{ statementId: e.id, key: e.lines[0].key, decision: 'correct' }]
    ).lines;
    expect(l.verdict).toBe('matches');
    expect(auditStateOf(l, {})).toBe('ok');
  });

  it('is to_claim when the owner disputed the charge, whatever its verdict', () => {
    const e = statement([line()]);
    const [l] = run(
      [e],
      [],
      [{ statementId: e.id, key: e.lines[0].key, decision: 'disputed' }]
    ).lines;
    expect(auditStateOf(l, {})).toBe('to_claim');
  });

  it('is ok for payments and refunds', () => {
    const e = statement([
      line({ type: 'payment', description: 'Abono', amount: 200_000 }),
      line({ type: 'refund', description: 'Devolución', amount: 10_000 }),
    ]);
    const { lines } = run([e], []);
    expect(lines.map((l) => [l.verdict, auditStateOf(l, {})])).toEqual([
      ['payment', 'ok'],
      ['refund', 'ok'],
    ]);
  });

  it('moves pending -> resolved -> pending after the undo, and ignored -> pending', () => {
    const e = statement([line()]);
    const key = e.lines[0].key;
    const before = run([e], [cash()]).lines[0];
    const fixed = run([e], [expense()]).lines[0];
    const fixes: Record<string, FixType> = { [fixKeyOf(fixed)]: 'to_credit' };
    const undone = run([e], [cash()]).lines[0];
    const ignored = run(
      [e],
      [cash()],
      [{ statementId: e.id, key, decision: 'correct' }]
    ).lines[0];
    const reopened = run([e], [cash()]).lines[0];

    expect([
      auditStateOf(before, {}),
      auditStateOf(fixed, fixes),
      auditStateOf(undone, {}),
      auditStateOf(ignored, {}),
      auditStateOf(reopened, {}),
    ]).toEqual(['pending', 'resolved', 'pending', 'ignored', 'pending']);
  });
});

describe('auditSummary', () => {
  const ZERO_VERDICTS = {
    matches: 0,
    wrong_card: 0,
    wrong_payment_method: 0,
    different_amount: 0,
    unregistered: 0,
    suspicious: 0,
    bank_fee: 0,
    no_history: 0,
    payment: 0,
    refund: 0,
  };

  it('counts every verdict key, the leftovers and the states', () => {
    const e = statement([
      line({ description: 'Panadería Aurora', amount: 50_000 }),
      line({ description: 'Tienda Ropa', amount: 80_000, date: '2026-11-11' }),
      line({ description: 'Gasolina', amount: 120_000, date: '2026-11-12' }),
      line({ description: 'Cine', amount: 40_000, date: '2026-11-13' }),
      line({ description: 'Libros', amount: 70_000, date: '2026-11-14' }),
      line({ description: 'Cafe', amount: 15_000, date: '2026-11-15' }),
      line({ type: 'payment', description: 'Abono', amount: 200_000 }),
    ]);
    const k = (i: number) => e.lines[i].key;
    const r = run(
      [e],
      [
        expense({ description: 'Panadería Aurora', amount: 50_000 }),
        expense({
          description: 'Tienda Ropa',
          amount: 80_000,
          date: '2026-11-11',
          method: 'cash',
          creditCardId: null,
        }),
        expense({
          description: 'Gasolina',
          amount: 100_000,
          date: '2026-11-12',
        }),
        expense({
          description: 'Almuerzo',
          amount: 33_000,
          date: '2026-11-05',
        }),
      ],
      [
        { statementId: e.id, key: k(3), decision: 'correct' },
        { statementId: e.id, key: k(4), decision: 'disputed' },
      ]
    );
    expect(
      Object.fromEntries(r.lines.map((l) => [l.line.description, l.verdict]))
    ).toEqual({
      'Panadería Aurora': 'matches',
      'Tienda Ropa': 'wrong_payment_method',
      Gasolina: 'different_amount',
      Cine: 'unregistered',
      Libros: 'unregistered',
      Cafe: 'unregistered',
      Abono: 'payment',
    });
    expect(r.leftovers.map((s) => s.type)).toEqual(['not_charged']);

    expect(auditSummary(r, {})).toEqual({
      matches: 1,
      byVerdict: {
        ...ZERO_VERDICTS,
        wrong_payment_method: 1,
        different_amount: 1,
        unregistered: 1,
        payment: 0,
      },
      leftovers: { not_charged: 1, duplicate: 0 },
      states: {
        pending: 4,
        resolved: 0,
        ignored: 1,
        to_claim: 1,
        ok: 2,
      },
    });
  });

  it('counts a fixed charge as resolved and matching', () => {
    const e = statement([line()]);
    const r = run([e], [expense()]);
    const fixes = { [fixKeyOf(r.lines[0])]: 'to_credit' as FixType };
    expect(auditSummary(r, fixes)).toEqual({
      matches: 1,
      byVerdict: ZERO_VERDICTS,
      leftovers: { not_charged: 0, duplicate: 0 },
      states: { pending: 0, resolved: 1, ignored: 0, to_claim: 0, ok: 0 },
    });
  });

  it('separates duplicated leftovers and counts the ignored ones as ignored', () => {
    const e = statement([line()]);
    const original = expense({ id: 'orig' });
    const twin = expense({ id: 'twin' });
    const r = run([e], [original, twin]);
    const duplicate = r.leftovers.find((s) => s.type === 'duplicate');
    expect(duplicate).toBeDefined();
    const withDecision = run(
      [e],
      [original, twin],
      [{ statementId: e.id, key: duplicate!.key, decision: 'correct' }]
    );
    expect(auditSummary(r, {}).leftovers).toEqual({
      not_charged: 0,
      duplicate: 1,
    });
    expect(auditSummary(withDecision, {})).toEqual({
      matches: 1,
      byVerdict: ZERO_VERDICTS,
      leftovers: { not_charged: 0, duplicate: 0 },
      states: { pending: 0, resolved: 0, ignored: 1, to_claim: 0, ok: 1 },
    });
  });

  it('goes back to pending after the fix is undone', () => {
    const e = statement([line()]);
    const reopened = run([e], [cash()]);
    const summary = auditSummary(reopened, {});
    expect(summary.byVerdict.wrong_payment_method).toBe(1);
    expect(summary.states).toEqual({
      pending: 1,
      resolved: 0,
      ignored: 0,
      to_claim: 0,
      ok: 0,
    });
  });
});
