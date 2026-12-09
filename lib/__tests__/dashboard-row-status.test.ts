import { getCategoryRowStatus } from '../dashboard-row-status';
import type { BudgetSummaryItem } from '@/types/dashboard';

const GREEN = 'bg-green-100 dark:bg-green-950/50';
const PURPLE = 'bg-purple-200 dark:bg-purple-900';
const WHITE = 'bg-white dark:bg-gray-800';
const RED = 'bg-red-100 dark:bg-red-950/50';
const YELLOW = 'bg-yellow-100 dark:bg-yellow-950/50';

const item = (o: Partial<BudgetSummaryItem> = {}): BudgetSummaryItem => ({
  category_id: '1',
  category_name: 'X',
  credit_budget: 0,
  cash_debit_budget: 100,
  expected_amount: 100,
  total_amount: 50,
  confirmed_amount: 50,
  pending_amount: 0,
  credit_amount: 0,
  debit_amount: 0,
  cash_amount: 50,
  remaining: 50,
  ...o,
});

describe('getCategoryRowStatus (sin marca)', () => {
  it('morado si hay pendientes', () => {
    expect(
      getCategoryRowStatus(item({ pending_amount: 10 }), false).backgroundClass
    ).toBe(PURPLE);
  });
  it('morado gana sobre blanco', () => {
    expect(
      getCategoryRowStatus(item({ pending_amount: 10, total_amount: 0 }), false)
        .backgroundClass
    ).toBe(PURPLE);
  });
  it('blanco sin gastos', () => {
    expect(
      getCategoryRowStatus(item({ total_amount: 0, remaining: 100 }), false)
        .backgroundClass
    ).toBe(WHITE);
  });
  it('sin color si queda restante positivo', () => {
    expect(getCategoryRowStatus(item(), false).backgroundClass).toBe('');
  });
  it('verde si restante es 0', () => {
    expect(
      getCategoryRowStatus(item({ remaining: 0 }), false).backgroundClass
    ).toBe(GREEN);
  });
  it('verde si sobregasto <= 10%', () => {
    expect(
      getCategoryRowStatus(item({ remaining: -10 }), false).backgroundClass
    ).toBe(GREEN);
  });
  it('amarillo si sobregasto > 10% (frontera estricta)', () => {
    expect(
      getCategoryRowStatus(item({ remaining: -11 }), false).backgroundClass
    ).toBe(YELLOW);
  });
  it('amarillo justo bajo 30%', () => {
    expect(
      getCategoryRowStatus(item({ remaining: -29 }), false).backgroundClass
    ).toBe(YELLOW);
  });
  it('rojo si sobregasto >= 30% (frontera inclusiva)', () => {
    expect(
      getCategoryRowStatus(item({ remaining: -30 }), false).backgroundClass
    ).toBe(RED);
  });
  it('showPendingIndicator es false', () => {
    expect(
      getCategoryRowStatus(item({ pending_amount: 10 }), false)
        .showPendingIndicator
    ).toBe(false);
  });
});

describe('getCategoryRowStatus (marcada)', () => {
  it.each([
    ['morado', { pending_amount: 10 }],
    ['blanco', { total_amount: 0, remaining: 100 }],
    ['rojo', { remaining: -50 }],
    ['amarillo', { remaining: -20 }],
    ['sin color', {}],
  ])('verde aunque sea %s', (_n, o) => {
    expect(getCategoryRowStatus(item(o), true).backgroundClass).toBe(GREEN);
  });
  it('indicador sólo si pending_amount > 0', () => {
    expect(
      getCategoryRowStatus(item({ pending_amount: 10 }), true)
        .showPendingIndicator
    ).toBe(true);
    expect(getCategoryRowStatus(item(), true).showPendingIndicator).toBe(false);
  });
});
