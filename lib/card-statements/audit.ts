import { isPending } from '@/lib/card-statements/matching';
import type {
  AuditState,
  FixType,
  LeftoverExpense,
  ReconciledLine,
  ReconciliationResult,
  Verdict,
} from '@/types/card-statements';

export const VERDICTS: Verdict[] = [
  'matches',
  'wrong_card',
  'wrong_payment_method',
  'different_amount',
  'unregistered',
  'suspicious',
  'bank_fee',
  'no_history',
  'payment',
  'refund',
];

export const AUDIT_STATES: AuditState[] = [
  'pending',
  'resolved',
  'ignored',
  'to_claim',
  'ok',
];

export interface AuditSummary {
  /** Cobros que cuadran con un gasto. */
  matches: number;
  /** Cobros que todavía esperan una acción, por veredicto. */
  byVerdict: Record<Verdict, number>;
  /** Gastos registrados que el extracto no cobra y siguen sin decidir. */
  leftovers: { not_charged: number; duplicate: number };
  states: Record<AuditState, number>;
}

/** Llave con la que `fixes` guarda el arreglo de una línea. */
export const fixKeyOf = (l: Pick<ReconciledLine, 'statementId' | 'line'>) =>
  `${l.statementId}#${l.line.key}`;

/**
 * En qué punto de la auditoría está un cobro. Un cobro que siempre cuadró es
 * `ok`: solo es `resolved` si la app le aplicó un arreglo.
 */
export function auditStateOf(
  l: ReconciledLine,
  fixes: Record<string, FixType>
): AuditState {
  if (l.decision === 'disputed') return 'to_claim';
  if (l.decision === 'correct' && l.verdict !== 'matches') return 'ignored';
  const pending = isPending(l);
  if (fixes[fixKeyOf(l)] && !pending) return 'resolved';
  return pending ? 'pending' : 'ok';
}

const leftoverState = (s: LeftoverExpense): AuditState =>
  s.decision === 'disputed'
    ? 'to_claim'
    : s.decision === 'correct'
      ? 'ignored'
      : 'pending';

/** Los conteos de la auditoría de uno o varios extractos. */
export function auditSummary(
  result: ReconciliationResult,
  fixes: Record<string, FixType>
): AuditSummary {
  const byVerdict = Object.fromEntries(VERDICTS.map((v) => [v, 0])) as Record<
    Verdict,
    number
  >;
  const states = Object.fromEntries(AUDIT_STATES.map((s) => [s, 0])) as Record<
    AuditState,
    number
  >;
  const summary: AuditSummary = {
    matches: 0,
    byVerdict,
    leftovers: { not_charged: 0, duplicate: 0 },
    states,
  };
  for (const l of result.lines) {
    const state = auditStateOf(l, fixes);
    states[state] += 1;
    if (l.verdict === 'matches') summary.matches += 1;
    if (state === 'pending') byVerdict[l.verdict] += 1;
  }
  for (const s of result.leftovers) {
    const state = leftoverState(s);
    states[state] += 1;
    if (state === 'pending') summary.leftovers[s.type] += 1;
  }
  return summary;
}
