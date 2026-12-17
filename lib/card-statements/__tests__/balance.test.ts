import { totalBalanceOf } from '../balance';
import { line, statement } from './factory';

const deferred = (balance: number, installments = 12) =>
  line({ installment: 3, installments, balance });

describe('totalBalanceOf', () => {
  it('uses the printed total balance when the bank prints it', () => {
    const parsed = {
      ...statement([deferred(900_000)], {
        minimumPayment: 410_000,
        totalPayment: 3_200_000,
      }),
      totalBalance: 5_000_000,
      totalBalanceSource: 'printed' as const,
    };

    expect(totalBalanceOf(parsed)).toEqual({
      totalBalance: 5_000_000,
      totalBalanceSource: 'printed',
    });
  });

  it('adds the printed minimum payment to the deferred balances, never the total payment', () => {
    const parsed = statement(
      [
        deferred(900_000),
        deferred(350_000, 6),
        line({ installments: 1, balance: 0 }),
      ],
      { minimumPayment: 410_000, totalPayment: 3_200_000 }
    );

    expect(totalBalanceOf(parsed)).toEqual({
      totalBalance: 1_660_000,
      totalBalanceSource: 'computed',
    });
  });

  it('equals the printed minimum when no line is deferred', () => {
    const parsed = statement([line({ installments: 1, balance: 0 })], {
      minimumPayment: 120_000,
      totalPayment: 300_000,
    });

    expect(totalBalanceOf(parsed)).toEqual({
      totalBalance: 120_000,
      totalBalanceSource: 'computed',
    });
  });

  it('fills a stored row of any bank that has neither field', () => {
    const lines = [deferred(1_000_000)];
    const rows = (['nu', 'falabella', 'davivienda'] as const).map((bank) =>
      totalBalanceOf(
        statement(lines, {
          bank,
          minimumPayment: 200_000,
          totalPayment: 900_000,
        })
      )
    );

    expect(rows).toEqual([
      { totalBalance: 1_200_000, totalBalanceSource: 'computed' },
      { totalBalance: 1_200_000, totalBalanceSource: 'computed' },
      { totalBalance: 1_200_000, totalBalanceSource: 'computed' },
    ]);
  });

  it('keeps the printed minimum as the base when its sum check fails', () => {
    const parsed = statement([deferred(900_000)], {
      minimumPayment: 410_000,
      totalPayment: 3_200_000,
      sumChecks: [
        {
          name: 'Pago mínimo',
          computed: 395_000,
          printed: 410_000,
          matches: false,
        },
      ],
    });

    expect(totalBalanceOf(parsed)).toEqual({
      totalBalance: 1_310_000,
      totalBalanceSource: 'computed',
    });
    expect(parsed.sumChecks).toEqual([
      {
        name: 'Pago mínimo',
        computed: 395_000,
        printed: 410_000,
        matches: false,
      },
    ]);
  });
});
