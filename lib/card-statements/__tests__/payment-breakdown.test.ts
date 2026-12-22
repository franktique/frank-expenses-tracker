import { paymentBreakdown } from '../payment-breakdown';
import { withKeys } from '../readers/common';
import { line } from './factory';

describe('paymentBreakdown', () => {
  it('separa lo de 1 cuota de las cuotas y obligaciones anteriores', () => {
    const lines = withKeys([
      line({ description: 'Panadería Aurora', amount: 50_000 }),
      line({
        type: 'cash_advance',
        description: 'Avance cajero',
        amount: 200_000,
        commission: 1_000,
      }),
      line({
        description: 'Nevera',
        amount: 2_400_000,
        installment: 3,
        installments: 10,
        principal: 240_000,
        interest: 36_000,
        balance: 1_680_000,
      }),
      line({
        description: 'Televisor',
        amount: 1_200_000,
        installment: 1,
        installments: 12,
        principal: 100_000,
        balance: 1_100_000,
      }),
      line({
        type: 'fee',
        fee: 'interest',
        description: 'Intereses corrientes',
        amount: 12_000,
        principal: 12_000,
      }),
      line({
        type: 'late',
        fee: 'overdue_balance',
        description: 'Saldo en mora del mes anterior',
        amount: 5_000,
        principal: 5_000,
      }),
      line({
        type: 'late',
        fee: 'late_interest',
        description: 'Intereses de mora',
        amount: 700,
        principal: 700,
      }),
      line({
        type: 'fee',
        fee: 'insurance',
        description: 'Seguro de vida',
        amount: 9_900,
        principal: 9_900,
      }),
      line({
        type: 'payment',
        description: 'Abono PSE',
        amount: 300_000,
        principal: -300_000,
      }),
      line({
        type: 'refund',
        description: 'Devolución tienda',
        amount: 20_000,
        principal: -20_000,
      }),
    ]);
    expect(paymentBreakdown(lines)).toEqual({
      singleInstallment: 251_000,
      obligations: {
        previous: 276_000,
        current: 100_000,
        overdue: 5_000,
        total: 381_000,
      },
      deferredItems: [
        {
          key: lines[2].key,
          description: 'Nevera',
          installment: 3,
          installments: 10,
          due: 276_000,
          balance: 1_680_000,
        },
        {
          key: lines[3].key,
          description: 'Televisor',
          installment: 1,
          installments: 12,
          due: 100_000,
          balance: 1_100_000,
        },
      ],
      fees: 22_600,
      credits: { received: 320_000, applied: -20_000 },
      total: 634_600,
    });
  });

  it('un extracto sin movimientos queda en ceros', () => {
    expect(paymentBreakdown([])).toEqual({
      singleInstallment: 0,
      obligations: { previous: 0, current: 0, overdue: 0, total: 0 },
      deferredItems: [],
      fees: 0,
      credits: { received: 0, applied: 0 },
      total: 0,
    });
  });

  it('lo abonado antes del corte no suma al pago', () => {
    const lines = withKeys([
      line({ description: 'Pagada antes', amount: 80_000, prepaid: true }),
    ]);
    expect(paymentBreakdown(lines).singleInstallment).toBe(0);
  });
});
