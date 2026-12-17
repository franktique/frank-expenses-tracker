import type { StoredStatement, ReconciledLine } from '@/types/card-statements';

/** Lo que un botón le cambia a un gasto, en el formato de /api/expenses. */
export interface ExpenseChange {
  credit_card_id?: string | null;
  payment_method?: 'credit' | 'debit' | 'cash';
  amount?: number;
  date?: string;
}

/** Lo que el extracto sabe de un gasto que falta: el resto lo pone el dueño. */
export interface BankExpense {
  date: string;
  payment_method: 'credit';
  amount: number;
  credit_card_id: string;
}

const alreadyDecided = 'Ya dijiste qué pasa con este cobro';
const no = (reason: string): never => {
  throw new Error(reason);
};

/** Pone el gasto en la tarjeta que lo cobra. */
export function fixCard(l: ReconciledLine, e: StoredStatement): ExpenseChange {
  if (l.decision) return no(alreadyDecided);
  if (l.verdict !== 'wrong_card' || !l.expenses[0])
    return no('Este cobro no está en otra tarjeta');
  if (!e.creditCardId) return no('El extracto no tiene tarjeta en la app');
  return { credit_card_id: e.creditCardId, payment_method: 'credit' };
}

/** Pasa a crédito, en la tarjeta del extracto, un gasto en efectivo o débito. */
export function fixPaymentMethod(
  l: ReconciledLine,
  e: StoredStatement
): ExpenseChange {
  if (l.decision) return no(alreadyDecided);
  if (l.verdict !== 'wrong_payment_method' || !l.expenses[0])
    return no('Este cobro no está registrado con otro medio de pago');
  if (!e.creditCardId) return no('El extracto no tiene tarjeta en la app');
  return { payment_method: 'credit', credit_card_id: e.creditCardId };
}

/** Deja el gasto con el valor que cobra el banco. */
export function fixAmount(l: ReconciledLine): ExpenseChange {
  if (l.decision) return no(alreadyDecided);
  if (l.verdict !== 'different_amount' || !l.expenses[0])
    return no('Este cobro no tiene otro valor');
  return { amount: Math.round(l.line.amount) };
}

/** Registra la compra que falta. Nunca una que ya tiene gasto. */
export function fixRegister(
  l: ReconciledLine,
  e: StoredStatement
): BankExpense {
  if (l.decision) return no(alreadyDecided);
  if (l.expenses.length) return no('Este cobro ya tiene un gasto');
  if (l.verdict !== 'unregistered' && l.verdict !== 'suspicious')
    return no('Este cobro no es una compra por registrar');
  if (!e.creditCardId) return no('El extracto no tiene tarjeta en la app');
  return {
    date: l.line.date,
    payment_method: 'credit',
    amount: Math.round(l.line.amount),
    credit_card_id: e.creditCardId,
  };
}
