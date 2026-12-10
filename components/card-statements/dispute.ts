import { shortDate, formatPesos } from '@/lib/card-statements/format';
import {
  BANK_LABELS,
  type StoredStatement,
  type ReconciledLine,
} from '@/types/card-statements';

type Reason =
  | 'double'
  | 'paid'
  | 'on_time'
  | 'wrong'
  | 'amount'
  | 'fee'
  | 'unknown';

/** Por qué se reclama: "no lo reconozco" abre un caso de fraude. */
function reasonOf(l: ReconciledLine): Reason {
  if (l.line.fee === 'overdue_balance') return 'paid';
  if (l.line.type === 'late') return 'on_time';
  const has = (t: string) => l.alerts.some((a) => a.type === t);
  if (has('double_charge')) return 'double';
  if (has('high_interest') || has('wrong_installment')) return 'wrong';
  if (l.verdict === 'different_amount') return 'amount';
  if (l.verdict === 'bank_fee') return 'fee';
  return 'unknown';
}

const BUTTON_TEXT: Record<Reason, string> = {
  double: 'Me cobraron de más',
  paid: 'Ya pagué',
  on_time: 'Pagué a tiempo',
  wrong: 'Está mal cobrado',
  amount: 'Me cobraron otro valor',
  fee: 'No lo acepto',
  unknown: 'No lo reconozco',
};
export const disputeLabel = (l: ReconciledLine) => BUTTON_TEXT[reasonOf(l)];
export const isDoubleCharge = (l: ReconciledLine) => reasonOf(l) === 'double';

const DISPUTE_TEXT: Record<Reason, string> = {
  double: 'Me cobraron más veces de las que compré:',
  paid: 'Ya pagué este saldo y sigue apareciendo. Por favor aplíquenlo:',
  on_time: 'Pagué a tiempo y me cobran por pagar tarde:',
  wrong: 'La cuota o el interés no corresponden:',
  amount: 'Me cobraron un valor distinto al que compré:',
  fee: 'No autoricé este cobro, o me lo subieron sin avisar:',
  unknown: 'No reconozco:',
};

/** Mensaje listo para pegar en el chat del banco. */
export function disputeMessage(
  lines: ReconciledLine[],
  e: StoredStatement
): string {
  const mine = lines.filter((l) => l.statementId === e.id);
  const reasons = Array.from(new Set(mine.map(reasonOf)));
  const parts = reasons.map((m) => {
    const items = mine
      .filter((l) => reasonOf(l) === m)
      .map((l) => {
        const expense = m === 'amount' ? l.expenses[0] : undefined;
        return (
          `- ${shortDate(l.line.date, true)}, ${l.line.description}, ${formatPesos(l.line.amount)}` +
          (expense ? ` (compré por ${formatPesos(expense.amount)})` : '')
        );
      });
    return `${DISPUTE_TEXT[m]}\n${items.join('\n')}`;
  });
  return (
    `Hola, ${BANK_LABELS[e.bank]}. Tengo un reclamo del extracto con corte al ${shortDate(e.cutoff, true)} ` +
    `de mi tarjeta terminada en ${e.lastFour}.\n\n` +
    `${parts.join('\n\n')}\n\n` +
    `Por favor revisen y díganme el número del reclamo. Gracias.`
  );
}
