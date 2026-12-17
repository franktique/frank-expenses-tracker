import { paymentBreakdown } from '../payment-breakdown';
import { withKeys } from '../readers/common';
import { line } from './factory';

describe('paymentBreakdown', () => {
  it('reparte el pago del mes entre compras, cuotas, intereses, cargos y abonos', () => {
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
        type: 'fee',
        fee: 'interest',
        description: 'Intereses corrientes',
        amount: 12_000,
        principal: 12_000,
      }),
      line({
        type: 'late',
        fee: 'overdue_balance',
        description: 'Intereses de mora',
        amount: 5_000,
        principal: 5_000,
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
      purchases: 251_000,
      deferred: {
        items: [
          {
            key: lines[2].key,
            description: 'Nevera',
            installment: 3,
            installments: 10,
            due: 276_000,
            balance: 1_680_000,
          },
        ],
        total: 276_000,
      },
      interest: 17_000,
      charges: 9_900,
      credits: 320_000,
    });
  });

  it('un extracto sin movimientos queda en ceros', () => {
    expect(paymentBreakdown([])).toEqual({
      purchases: 0,
      deferred: { items: [], total: 0 },
      interest: 0,
      charges: 0,
      credits: 0,
    });
  });

  it('lo abonado antes del corte no suma al pago', () => {
    const lines = withKeys([
      line({ description: 'Pagada antes', amount: 80_000, prepaid: true }),
    ]);
    expect(paymentBreakdown(lines).purchases).toBe(0);
  });
});
