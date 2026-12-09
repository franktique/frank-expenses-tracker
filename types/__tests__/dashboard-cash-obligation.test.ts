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
  describe('with completed categories', () => {
    const done = (...ids: string[]) => new Set(ids);

    it('uses the amount actually paid for an under-spent marked category (SC-001)', () => {
      const r = calculateCashObligationBalance(
        1000000,
        [
          item({
            cash_debit_budget: 500000,
            cash_amount: 300000,
            debit_amount: 130000,
          }),
        ],
        done('1')
      );
      expect(r).toEqual({ obligations: 430000, balance: 570000 });
      const base = calculateCashObligationBalance(1000000, [
        item({
          cash_debit_budget: 500000,
          cash_amount: 300000,
          debit_amount: 130000,
        }),
      ]);
      expect(r.balance - base.balance).toBe(70000);
    });

    it('uses the real amount for an over-spent marked category', () => {
      const r = calculateCashObligationBalance(
        1000,
        [item({ cash_debit_budget: 300, cash_amount: 250, debit_amount: 150 })],
        done('1')
      );
      expect(r).toEqual({ obligations: 400, balance: 600 });
    });

    it('contributes 0 when marked with budget and no payments', () => {
      const r = calculateCashObligationBalance(
        1000,
        [item({ cash_debit_budget: 300 })],
        done('1')
      );
      expect(r).toEqual({ obligations: 0, balance: 1000 });
    });

    it('leaves the KPI unchanged when marked without cash/debit budget', () => {
      const items = [item({ cash_amount: 120, debit_amount: 30 })];
      expect(calculateCashObligationBalance(1000, items, done('1'))).toEqual(
        calculateCashObligationBalance(1000, items)
      );
    });

    it('ignores marked ids that are absent from the summary', () => {
      const items = [item({ cash_debit_budget: 300, cash_amount: 100 })];
      expect(calculateCashObligationBalance(1000, items, done('zzz'))).toEqual(
        calculateCashObligationBalance(1000, items)
      );
    });

    it('matches current behavior with an empty set or omitted argument (SC-004)', () => {
      const items = [
        item({ cash_debit_budget: 300, cash_amount: 100 }),
        item({ category_id: '2', cash_amount: 50, debit_amount: 20 }),
      ];
      const base = calculateCashObligationBalance(1000, items);
      expect(calculateCashObligationBalance(1000, items, new Set())).toEqual(
        base
      );
      expect(calculateCashObligationBalance(1000, items, undefined)).toEqual(
        base
      );
    });

    it('uses cash_amount + debit_amount including pending payments', () => {
      const r = calculateCashObligationBalance(
        1000,
        [
          item({
            cash_debit_budget: 400,
            cash_amount: 150,
            debit_amount: 50,
            pending_amount: 100,
          }),
        ],
        done('1')
      );
      expect(r).toEqual({ obligations: 200, balance: 800 });
    });
  });
});
