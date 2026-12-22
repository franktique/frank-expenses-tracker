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
  /** Compras y avances a 1 cuota. */
  singleInstallment: number;
  /** Lo que ya estaba comprometido o se difirió a más de 1 cuota. */
  obligations: {
    /** Cuotas de la 2 en adelante. */
    previous: number;
    /** Primera cuota de lo que se acaba de diferir. */
    current: number;
    /** Saldo en mora que viene de extractos anteriores. */
    overdue: number;
    total: number;
  };
  /** Cada compra a cuotas detrás de `previous` y `current`. */
  deferredItems: DeferredPurchase[];
  /** Intereses cobrados aparte, seguros, manejo y otros cargos. */
  fees: number;
  credits: {
    /** Abonos y devoluciones del periodo, en positivo. */
    received: number;
    /** Lo que el banco resta del pago del mes, en negativo o cero. */
    applied: number;
  };
  /** Suma de todo lo anterior: debe dar el pago mínimo, no la deuda total. */
  total: number;
}

/** De dónde sale cada peso del pago del mes, según las líneas del extracto. */
export function paymentBreakdown(lines: StatementLine[]): PaymentBreakdown {
  let singleInstallment = 0;
  let previous = 0;
  let current = 0;
  let overdue = 0;
  let fees = 0;
  let received = 0;
  let applied = 0;
  const deferredItems: DeferredPurchase[] = [];

  for (const l of lines) {
    const due = amountDue(l);
    if (l.type === 'payment' || l.type === 'refund') {
      received += Math.abs(l.amount);
      applied += due;
    } else if (l.fee === 'overdue_balance') {
      overdue += due;
    } else if (l.type === 'fee' || l.type === 'late') {
      fees += due;
    } else if ((l.installments ?? 1) > 1) {
      const installment = l.installment ?? 1;
      deferredItems.push({
        key: l.key,
        description: l.description,
        installment,
        installments: l.installments ?? 1,
        due,
        balance: l.balance,
      });
      if (installment > 1) previous += due;
      else current += due;
    } else {
      singleInstallment += due;
    }
  }

  const obligations = previous + current + overdue;
  return {
    singleInstallment: toCents(singleInstallment),
    obligations: {
      previous: toCents(previous),
      current: toCents(current),
      overdue: toCents(overdue),
      total: toCents(obligations),
    },
    deferredItems,
    fees: toCents(fees),
    credits: { received: toCents(received), applied: toCents(applied) },
    total: toCents(singleInstallment + obligations + fees + applied),
  };
}
