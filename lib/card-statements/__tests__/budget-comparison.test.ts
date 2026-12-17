import { compareWithBudget } from '../budget-comparison';
import { statement } from './factory';

const PERIOD = { id: 'p-dec', name: 'Diciembre 2026' };
const DECEMBER = { period: PERIOD, month: 11, year: 2026 };
const NO_PERIOD = { period: null, month: 11, year: 2026 };

const nu = statement([], {
  id: 's-nu',
  paymentCategoryId: 'cat-nu',
  totalPayment: 3_200_000,
  minimumPayment: 410_000,
});

describe('compareWithBudget', () => {
  it('compares one statement with the budgeted and paid amounts', () => {
    expect(
      compareWithBudget(
        [nu],
        { 'cat-nu': { expected: 3_500_000, paid: 1_000_000 } },
        'cat-nu',
        DECEMBER
      )
    ).toEqual({
      categoryId: 'cat-nu',
      statementIds: ['s-nu'],
      totalPayment: 3_200_000,
      minimumPayment: 410_000,
      period: PERIOD,
      expected: 3_500_000,
      paid: 1_000_000,
      diffTotal: 300_000,
      diffMinimum: 3_090_000,
      remainingTotal: 2_200_000,
      remainingMinimum: 0,
    });
  });

  it('never reports a negative amount left to pay once the payment is covered', () => {
    expect(
      compareWithBudget(
        [nu],
        { 'cat-nu': { expected: 3_000_000, paid: 3_500_000 } },
        'cat-nu',
        DECEMBER
      )
    ).toEqual({
      categoryId: 'cat-nu',
      statementIds: ['s-nu'],
      totalPayment: 3_200_000,
      minimumPayment: 410_000,
      period: PERIOD,
      expected: 3_000_000,
      paid: 3_500_000,
      diffTotal: -200_000,
      diffMinimum: 2_590_000,
      remainingTotal: 0,
      remainingMinimum: 0,
    });
  });

  it('sums the statements of two cards that share the category and month', () => {
    const falabella = statement([], {
      id: 's-fa',
      bank: 'falabella',
      lastFour: '2222',
      paymentCategoryId: 'cat-nu',
      totalPayment: 800_000,
      minimumPayment: 90_000,
    });
    expect(
      compareWithBudget(
        [nu, falabella],
        { 'cat-nu': { expected: 4_000_000, paid: 100_000 } },
        'cat-nu',
        DECEMBER
      )
    ).toEqual({
      categoryId: 'cat-nu',
      statementIds: ['s-nu', 's-fa'],
      totalPayment: 4_000_000,
      minimumPayment: 500_000,
      period: PERIOD,
      expected: 4_000_000,
      paid: 100_000,
      diffTotal: 0,
      diffMinimum: 3_500_000,
      remainingTotal: 3_900_000,
      remainingMinimum: 400_000,
    });
  });

  it('sums two cutoffs of the same card that fall in the same payment month', () => {
    const second = statement([], {
      id: 's-nu-2',
      cutoff: '2026-11-25',
      paymentCategoryId: 'cat-nu',
      totalPayment: 100_000,
      minimumPayment: 20_000,
    });
    expect(
      compareWithBudget(
        [nu, second],
        { 'cat-nu': { expected: 3_300_000, paid: 0 } },
        'cat-nu',
        DECEMBER
      )
    ).toEqual({
      categoryId: 'cat-nu',
      statementIds: ['s-nu', 's-nu-2'],
      totalPayment: 3_300_000,
      minimumPayment: 430_000,
      period: PERIOD,
      expected: 3_300_000,
      paid: 0,
      diffTotal: 0,
      diffMinimum: 2_870_000,
      remainingTotal: 3_300_000,
      remainingMinimum: 430_000,
    });
  });

  it('does not mix statements of another category or another payment month', () => {
    const otherCategory = statement([], {
      id: 's-other',
      paymentCategoryId: 'cat-other',
      totalPayment: 999_000,
      minimumPayment: 99_000,
    });
    const otherMonth = statement([], {
      id: 's-nov',
      paymentCategoryId: 'cat-nu',
      paymentMonth: 10,
      totalPayment: 777_000,
      minimumPayment: 77_000,
    });
    const otherYear = statement([], {
      id: 's-2027',
      paymentCategoryId: 'cat-nu',
      paymentYear: 2027,
      totalPayment: 555_000,
      minimumPayment: 55_000,
    });
    expect(
      compareWithBudget(
        [nu, otherCategory, otherMonth, otherYear],
        { 'cat-nu': { expected: 3_500_000, paid: 0 } },
        'cat-nu',
        DECEMBER
      )
    ).toEqual({
      categoryId: 'cat-nu',
      statementIds: ['s-nu'],
      totalPayment: 3_200_000,
      minimumPayment: 410_000,
      period: PERIOD,
      expected: 3_500_000,
      paid: 0,
      diffTotal: 300_000,
      diffMinimum: 3_090_000,
      remainingTotal: 3_200_000,
      remainingMinimum: 410_000,
    });
  });

  it('leaves the budget fields null when the due month has no period', () => {
    expect(compareWithBudget([nu], {}, 'cat-nu', NO_PERIOD)).toEqual({
      categoryId: 'cat-nu',
      statementIds: ['s-nu'],
      totalPayment: 3_200_000,
      minimumPayment: 410_000,
      period: null,
      expected: null,
      paid: null,
      diffTotal: null,
      diffMinimum: null,
      remainingTotal: null,
      remainingMinimum: null,
    });
  });

  it('leaves the budget fields null when the category has no figures for the period', () => {
    expect(compareWithBudget([nu], {}, 'cat-nu', DECEMBER)).toEqual({
      categoryId: 'cat-nu',
      statementIds: ['s-nu'],
      totalPayment: 3_200_000,
      minimumPayment: 410_000,
      period: PERIOD,
      expected: null,
      paid: null,
      diffTotal: null,
      diffMinimum: null,
      remainingTotal: null,
      remainingMinimum: null,
    });
  });

  it('returns null while no payment category is chosen', () => {
    expect(compareWithBudget([nu], {}, null, DECEMBER)).toBeNull();
  });
});
