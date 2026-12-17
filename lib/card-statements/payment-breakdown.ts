import { amountDue } from './readers/common';
import { toCents } from './format';
import type { StatementLine } from '@/types/card-statements';

/** Una compra a cuotas con lo que pone este extracto en el pago. */
export interface DeferredPurchase {
  key: string;
  description: string;
  installment: number;
  installments: number;
  /** Lo que se paga este mes por esa compra. */
  due: number;
  /** Lo que todavía se debe de ella. */
  balance: number;
}

export interface PaymentBreakdown {
  /** Compras de un solo pago y avances del periodo. */
  purchases: number;
  deferred: { items: DeferredPurchase[]; total: number };
  /** Intereses de mora y corrientes cobrados como cargo. */
  interest: number;
  /** Seguros, manejo y otros cargos. */
  charges: number;
  /** Abonos y devoluciones, en positivo. */
  credits: number;
}

const INTEREST_FEES = new Set(['interest', 'late_interest', 'overdue_balance']);

/** De dónde sale cada peso del pago del mes, según las líneas del extracto. */
export function paymentBreakdown(lines: StatementLine[]): PaymentBreakdown {
  const result: PaymentBreakdown = {
    purchases: 0,
    deferred: { items: [], total: 0 },
    interest: 0,
    charges: 0,
    credits: 0,
  };
  for (const l of lines) {
    if (l.type === 'payment' || l.type === 'refund') {
      result.credits += Math.abs(l.amount);
    } else if (l.type === 'fee' || l.type === 'late') {
      const due = amountDue(l);
      if (l.type === 'late' || (l.fee && INTEREST_FEES.has(l.fee))) {
        result.interest += due;
      } else {
        result.charges += due;
      }
    } else if ((l.installments ?? 1) > 1) {
      const due = amountDue(l);
      result.deferred.items.push({
        key: l.key,
        description: l.description,
        installment: l.installment ?? 1,
        installments: l.installments ?? 1,
        due,
        balance: l.balance,
      });
      result.deferred.total += due;
    } else {
      result.purchases += amountDue(l);
    }
  }
  return {
    purchases: toCents(result.purchases),
    deferred: {
      items: result.deferred.items,
      total: toCents(result.deferred.total),
    },
    interest: toCents(result.interest),
    charges: toCents(result.charges),
    credits: toCents(result.credits),
  };
}
