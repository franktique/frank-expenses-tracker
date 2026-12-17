import {
  isNewFee,
  isPending,
  isPendingLeftover,
} from '@/lib/card-statements/matching';
import type {
  LeftoverExpense,
  ReconciledLine,
  ReconciliationResult,
} from '@/types/card-statements';

/** Las partes en que se divide lo que cobra el banco. */
export type Bucket =
  | 'alert'
  | 'dispute'
  | 'card'
  | 'missing'
  | 'amount'
  | 'matches'
  | 'accepted'
  | 'bank'
  | 'old';

export const BUCKETS: Record<
  Bucket,
  { name: string; bar: string; text: string }
> = {
  alert: {
    name: 'En duda',
    bar: 'bg-red-600 dark:bg-red-500',
    text: 'text-red-700 dark:text-red-400',
  },
  dispute: {
    name: 'Por reclamar',
    bar: 'bg-rose-400 dark:bg-rose-300',
    text: 'text-rose-700 dark:text-rose-300',
  },
  card: {
    name: 'En otra tarjeta',
    bar: 'bg-amber-500',
    text: 'text-amber-700 dark:text-amber-400',
  },
  missing: {
    name: 'Sin registrar',
    bar: 'bg-blue-600 dark:bg-blue-500',
    text: 'text-blue-700 dark:text-blue-400',
  },
  amount: {
    name: 'Por otro valor',
    bar: 'bg-violet-600 dark:bg-violet-500',
    text: 'text-violet-700 dark:text-violet-400',
  },
  matches: {
    name: 'Cuadra',
    bar: 'bg-emerald-600 dark:bg-emerald-500',
    text: 'text-emerald-700 dark:text-emerald-400',
  },
  accepted: {
    name: 'Aceptados',
    bar: 'bg-emerald-300 dark:bg-emerald-800',
    text: 'text-emerald-700 dark:text-emerald-400',
  },
  bank: {
    name: 'Del banco',
    bar: 'bg-slate-500',
    text: 'text-slate-600 dark:text-slate-400',
  },
  old: {
    name: 'De antes',
    bar: 'bg-slate-300 dark:bg-slate-700',
    text: 'text-slate-600 dark:text-slate-400',
  },
};

export const BUCKET_ORDER: Bucket[] = [
  'alert',
  'card',
  'missing',
  'amount',
  'matches',
  'accepted',
  'dispute',
  'bank',
  'old',
];

/** null para pagos y devoluciones: no son algo que el banco cobre. */
export function bucketOf(l: ReconciledLine): Bucket | null {
  if (l.verdict === 'payment' || l.verdict === 'refund') return null;
  if (l.decision === 'disputed') return 'dispute';
  // Aceptar un cobro no es tenerlo registrado: no se suma a lo que cuadra.
  if (l.decision === 'correct' && l.verdict !== 'matches') return 'accepted';
  switch (l.verdict) {
    case 'suspicious':
      return 'alert';
    case 'wrong_card':
    case 'wrong_payment_method':
      return 'card';
    case 'unregistered':
      return 'missing';
    case 'different_amount':
      return 'amount';
    case 'no_history':
      return 'old';
    case 'bank_fee':
      return l.line.type === 'late' || isNewFee(l) ? 'alert' : 'bank';
    default:
      return 'matches';
  }
}

export interface Groups {
  suspicious: ReconciledLine[];
  wrongCard: ReconciledLine[];
  toConfirm: ReconciledLine[];
  unregistered: ReconciledLine[];
  differentAmount: ReconciledLine[];
  overdueBalance: ReconciledLine[];
  late: ReconciledLine[];
  newFees: ReconciledLine[];
  leftovers: LeftoverExpense[];
  disputes: ReconciledLine[];
  matching: ReconciledLine[];
  byAmount: ReconciledLine[];
  accepted: ReconciledLine[];
  bank: ReconciledLine[];
  oldLines: ReconciledLine[];
  payments: ReconciledLine[];
  refunds: ReconciledLine[];
}

/** Cada línea cae en un solo grupo. */
export function groupLines(r: ReconciliationResult): Groups {
  const g: Groups = {
    suspicious: [],
    wrongCard: [],
    toConfirm: [],
    unregistered: [],
    differentAmount: [],
    overdueBalance: [],
    late: [],
    newFees: [],
    leftovers: r.leftovers.filter(isPendingLeftover),
    disputes: [],
    matching: [],
    byAmount: [],
    accepted: [],
    bank: [],
    oldLines: [],
    payments: [],
    refunds: [],
  };
  for (const l of r.lines) {
    if (l.verdict === 'payment') g.payments.push(l);
    else if (l.verdict === 'refund') g.refunds.push(l);
    else if (l.decision === 'disputed') g.disputes.push(l);
    else if (!isPending(l)) {
      if (l.verdict === 'matches')
        (l.amountOnly && !l.decision ? g.byAmount : g.matching).push(l);
      else if (l.decision === 'correct') g.accepted.push(l);
      else if (l.verdict === 'bank_fee') g.bank.push(l);
      else g.oldLines.push(l);
    } else if (l.line.fee === 'overdue_balance') g.overdueBalance.push(l);
    else if (l.line.type === 'late') g.late.push(l);
    else if (l.verdict === 'bank_fee') g.newFees.push(l);
    else if (l.verdict === 'suspicious') g.suspicious.push(l);
    else if (l.verdict === 'wrong_card' || l.verdict === 'wrong_payment_method')
      g.wrongCard.push(l);
    else if (l.verdict === 'different_amount') g.differentAmount.push(l);
    else if (l.candidate) g.toConfirm.push(l);
    else g.unregistered.push(l);
  }
  const byLineAmount = (a: ReconciledLine, b: ReconciledLine) =>
    b.amountDue - a.amountDue;
  for (const list of [
    g.suspicious,
    g.wrongCard,
    g.toConfirm,
    g.unregistered,
    g.differentAmount,
    g.overdueBalance,
    g.late,
    g.newFees,
    g.disputes,
  ]) {
    list.sort(byLineAmount);
  }
  for (const list of [
    g.matching,
    g.byAmount,
    g.accepted,
    g.bank,
    g.oldLines,
    g.payments,
    g.refunds,
  ]) {
    list.sort((a, b) => (a.line.date < b.line.date ? 1 : -1));
  }
  return g;
}

export const totalDue = (ls: ReconciledLine[]) =>
  ls.reduce((s, l) => s + l.amountDue, 0);

/** La plata en duda: de un gasto con otro valor, solo la diferencia. */
export const unresolvedAmount = (l: ReconciledLine) =>
  l.verdict === 'different_amount' && l.expenses[0]
    ? Math.min(l.amountDue, Math.abs(l.line.amount - l.expenses[0].amount))
    : l.amountDue;

export const totalUnresolved = (ls: ReconciledLine[]) =>
  ls.reduce((s, l) => s + unresolvedAmount(l), 0);

/** Cuánto pone cada parte en lo que cobra el banco. Siempre suma el total. */
export function amountsByBucket(ls: ReconciledLine[]): Map<Bucket, number> {
  const amounts = new Map<Bucket, number>();
  const sumOf = (c: Bucket, v: number) =>
    v > 0 && amounts.set(c, (amounts.get(c) ?? 0) + v);
  for (const l of ls) {
    const c = bucketOf(l);
    if (!c) continue;
    const doubt = c === 'amount' ? unresolvedAmount(l) : l.amountDue;
    sumOf(c, doubt);
    // De un gasto con otro valor, lo que sí registraste cuadra.
    sumOf('matches', l.amountDue - doubt);
  }
  return amounts;
}
