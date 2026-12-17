import { fixCard, fixPaymentMethod } from '../fixes';
import { reconcile } from '../matching';
import { expense, line, statement } from './factory';
import type { RegisteredExpense } from '@/types/card-statements';

const e = statement([line()]);
const lineOf = (
  g: RegisteredExpense,
  decision: 'correct' | 'disputed' | null = null
) =>
  reconcile({
    statements: [e],
    expenses: [g],
    historyStart: '2026-01-01',
    decisions: decision
      ? [{ statementId: e.id, key: e.lines[0].key, decision }]
      : [],
  }).lines[0];

const cash = expense({ method: 'cash', creditCardId: null });
const otherCard = expense({ creditCardId: 'c2' });

describe('fixPaymentMethod', () => {
  it('pasa el gasto a crédito en la tarjeta del extracto', () => {
    const l = lineOf(cash);
    expect(l.verdict).toBe('wrong_payment_method');
    expect(fixPaymentMethod(l, e)).toEqual({
      payment_method: 'credit',
      credit_card_id: 'c1',
    });
  });

  it('usa la tarjeta que tiene el extracto en la app', () => {
    const l = lineOf(expense({ method: 'debit', creditCardId: null }));
    expect(
      fixPaymentMethod(l, { ...e, creditCardId: 'c9', cardIds: ['c9'] })
    ).toEqual({ payment_method: 'credit', credit_card_id: 'c9' });
  });
});

describe('fixCard', () => {
  it('pasa a la tarjeta del extracto un gasto a crédito en otra', () => {
    expect(fixCard(lineOf(otherCard), e)).toEqual({
      credit_card_id: 'c1',
      payment_method: 'credit',
    });
  });

  it('rechaza un cobro que no está en otra tarjeta', () => {
    expect(() => fixCard(lineOf(expense()), e)).toThrow(
      'Este cobro no está en otra tarjeta'
    );
    expect(() => fixCard(lineOf(cash), e)).toThrow(
      'Este cobro no está en otra tarjeta'
    );
  });

  it('rechaza un cobro que ya tiene decisión', () => {
    expect(() => fixCard(lineOf(otherCard, 'correct'), e)).toThrow(
      'Ya dijiste qué pasa con este cobro'
    );
  });
});
