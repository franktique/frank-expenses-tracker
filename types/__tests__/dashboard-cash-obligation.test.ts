import {
  BudgetSummaryItem,
  calculateCashObligationBalance,
} from '../dashboard';

const item = (overrides: Partial<BudgetSummaryItem>): BudgetSummaryItem => ({
  category_id: '1',
  category_name: 'Cat',
  credit_budget: 0,
  cash_debit_budget: 0,
  expected_amount: 0,
  total_amount: 0,
  confirmed_amount: 0,
  pending_amount: 0,
  credit_amount: 0,
  debit_amount: 0,
  cash_amount: 0,
  remaining: 0,
  ...overrides,
});

describe('calculateCashObligationBalance', () => {
  it('subtracts the cash budget of an under-spent category', () => {
    const r = calculateCashObligationBalance(1000, [
      item({ cash_debit_budget: 300, cash_amount: 100 }),
    ]);
    expect(r).toEqual({ obligations: 300, balance: 700 });
  });

  it('subtracts only the cash budget of an over-spent category', () => {
    const r = calculateCashObligationBalance(1000, [
      item({ cash_debit_budget: 300, cash_amount: 250, debit_amount: 150 }),
    ]);
    expect(r).toEqual({ obligations: 300, balance: 700 });
  });

  it('subtracts cash/debit spending of categories without budget', () => {
    const r = calculateCashObligationBalance(1000, [
      item({ cash_amount: 120, debit_amount: 30 }),
    ]);
    expect(r).toEqual({ obligations: 150, balance: 850 });
  });

  it('treats a credit-only budget as unbudgeted for cash', () => {
    const r = calculateCashObligationBalance(1000, [
      item({ credit_budget: 500, cash_amount: 80, credit_amount: 400 }),
    ]);
    expect(r).toEqual({ obligations: 80, balance: 920 });
  });

  it('ignores credit spending and reports overdraft as negative', () => {
    const r = calculateCashObligationBalance(200, [
      item({ cash_debit_budget: 150, credit_amount: 999 }),
      item({ category_id: '2', cash_amount: 100 }),
    ]);
    expect(r).toEqual({ obligations: 250, balance: -50 });
  });
});
