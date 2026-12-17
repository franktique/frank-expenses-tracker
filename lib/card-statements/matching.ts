import type {
  StoredDecision,
  DecisionType,
  StoredStatement,
  RegisteredExpense,
  LeftoverExpense,
  ReconciledLine,
  StatementLine,
  ReconciliationResult,
  Verdict,
} from '@/types/card-statements';
import {
  feeAlert,
  lineAlerts,
  almostSameDay,
  doubleChargeText,
} from './alerts';
import { assign, type Edge } from './assignment';
import { REFUND_WORD, amountDue } from './readers/common';
import { daysBetween, shortDate, formatPesos, addDays } from './format';
import { words, similarity } from './similarity';

export interface MatchInput {
  statements: StoredStatement[];
  expenses: RegisteredExpense[];
  /** Fecha del gasto con tarjeta más antiguo de la app. */
  historyStart: string | null;
  decisions: { statementId: string; key: string; decision: StoredDecision }[];
  /** Por extracto, las líneas de los anteriores de la misma tarjeta. */
  previous?: Record<string, StatementLine[][]>;
}

interface Charge {
  id: string;
  statement: StoredStatement;
  line: StatementLine;
}

type Backing = {
  expenses: RegisteredExpense[];
  verdict:
    | 'matches'
    | 'wrong_card'
    | 'wrong_payment_method'
    | 'different_amount';
  amountOnly?: boolean;
};

const isCharge = (l: StatementLine) =>
  l.type === 'purchase' || l.type === 'cash_advance';
const nameOf = (g: RegisteredExpense) => `${g.description} ${g.store ?? ''}`;
const isOnCard = (g: RegisteredExpense, e: StoredStatement) =>
  g.method === 'credit' &&
  g.creditCardId !== null &&
  e.cardIds.includes(g.creditCardId);

/** Mismo valor, aceptando el redondeo de quien registra a mano. */
export function sameAmount(
  amount: number,
  registeredAmount: number,
  inDollars = false
): boolean {
  const diff = Math.abs(amount - registeredAmount);
  if (inDollars) return diff <= amount * 0.06;
  return diff <= Math.max(50, Math.min(1000, amount * 0.005));
}

type Weight = (c: Charge, g: RegisteredExpense) => number | null;

/** Dónde se guarda lo que el dueño dijo de un cobro y un gasto. */
export const pairKey = (lineKey: string, expenseId: string) =>
  `pair|${expenseId}|${lineKey}`;

const sameName = (c: Charge, g: RegisteredExpense) =>
  similarity(c.line.description, nameOf(g)) >= 0.5;

/** Mismo comercio, mismo valor y fecha cercana. */
const byName =
  (
    days: number,
    accepts: (c: Charge, g: RegisteredExpense) => boolean
  ): Weight =>
  (c, g) =>
    accepts(c, g) &&
    sameName(c, g) &&
    sameAmount(c.line.amount, g.amount, c.line.commission > 0)
      ? score(c, g, days)
      : null;

/** Otro nombre: exige el valor casi exacto y menos días. */
const byExactAmount =
  (
    days: number,
    accepts: (c: Charge, g: RegisteredExpense) => boolean
  ): Weight =>
  (c, g) =>
    accepts(c, g) && Math.abs(c.line.amount - g.amount) <= 50
      ? score(c, g, days)
      : null;

const onItsCard = (c: Charge, g: RegisteredExpense) => isOnCard(g, c.statement);
const onOther = (c: Charge, g: RegisteredExpense) =>
  g.method === 'credit' && !isOnCard(g, c.statement);
const notCredit = (_: Charge, g: RegisteredExpense) => g.method !== 'credit';

/** Misma tarjeta, registrado por el valor de la cuota. */
const INSTALLMENT_WEIGHT: Weight = (c, g) => {
  const { line, statement } = c;
  if (!isOnCard(g, statement) || (line.installments ?? 1) <= 1) return null;
  if (
    !sameAmount(amountDue(line), g.amount) &&
    !sameAmount(line.principal, g.amount)
  )
    return null;
  if (!sameName(c, g) || g.date < statement.start) return null;
  if (g.date > addDays(statement.cutoff, 20)) return null;
  return 100 + similarity(line.description, nameOf(g));
};

const OTHER_AMOUNT_WEIGHT: Weight = (c, g) => {
  if (!isOnCard(g, c.statement)) return null;
  const s = similarity(c.line.description, nameOf(g));
  const diff = Math.abs(c.line.amount - g.amount) / c.line.amount;
  if (s < 0.5 || diff > 0.35) return null;
  if (Math.abs(daysBetween(c.line.date, g.date)) > 2) return null;
  return 100 - diff * 100 + s * 10;
};

/** Más alto = mejor pareja. null = están a más de `ventana` días. */
function score(
  c: Charge,
  g: RegisteredExpense,
  windowDays: number
): number | null {
  const days = Math.abs(daysBetween(c.line.date, g.date));
  if (days > windowDays) return null;
  const s = similarity(c.line.description, nameOf(g));
  const diff = Math.abs(c.line.amount - g.amount) / c.line.amount;
  const withoutCard = g.method === 'credit' && g.creditCardId === null ? 10 : 0;
  return 1000 - days * 10 + s * 20 - diff * 50 + withoutCard;
}

export function reconcile(input: MatchInput): ReconciliationResult {
  const statements = [...input.statements]
    .filter((e) => e.creditCardId !== null)
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  const expenses = [...input.expenses].sort((a, b) =>
    a.date === b.date ? (a.id < b.id ? -1 : 1) : a.date < b.date ? -1 : 1
  );
  const decisions = new Map<string, DecisionType>();
  const confirmedPairs = new Set<string>();
  const rejected = new Set<string>();
  for (const { statementId, key, decision } of input.decisions) {
    const id = `${statementId}#${key}`;
    if (decision === 'is_match') confirmedPairs.add(id);
    else if (decision === 'not_match') rejected.add(id);
    else decisions.set(id, decision);
  }

  const charges: Charge[] = statements.flatMap((statement) =>
    statement.lines
      .filter(isCharge)
      .map((line) => ({ id: `${statement.id}#${line.key}`, statement, line }))
  );
  const backing = new Map<string, Backing>();
  const used = new Set<string>();
  // Lo que va a una categoría de pago de tarjeta es el pago, no una compra.
  const paymentCategories = new Set(statements.map((e) => e.paymentCategoryId));
  const purchases = expenses.filter(
    (g) => !paymentCategories.has(g.categoryId)
  );
  const byId = new Map(purchases.map((g) => [g.id, g]));

  const pairId = (c: Charge, g: RegisteredExpense) =>
    `${c.statement.id}#${pairKey(c.line.key, g.id)}`;
  const isRejected = (c: Charge, g: RegisteredExpense) =>
    rejected.has(pairId(c, g));

  const pair = (
    weight: Weight,
    verdict: Backing['verdict'],
    amountOnly = false
  ) => {
    const edges: Edge[] = [];
    for (const c of charges) {
      if (backing.has(c.id)) continue;
      for (const g of purchases) {
        if (used.has(g.id) || isRejected(c, g)) continue;
        const p = weight(c, g);
        // Entre dos cobros iguales, el gasto bueno va al que falta por decidir
        // y el problema se queda en el que ya se decidió.
        const already = decisions.has(c.id)
          ? verdict === 'matches'
            ? 1
            : -1
          : 0;
        if (p !== null)
          edges.push({ line: c.id, expense: g.id, weight: p - already });
      }
    }
    assign(edges).forEach((expenseId, chargeId) => {
      backing.set(chargeId, {
        expenses: [byId.get(expenseId)!],
        verdict,
        amountOnly,
      });
      used.add(expenseId);
    });
  };

  // De lo más firme a lo más débil: el nombre manda sobre la tarjeta, y un
  // gasto que ya respalda su cobro no queda disponible para uno dudoso.
  const confirmed =
    (accepts: typeof onItsCard): Weight =>
    (c, g) =>
      confirmedPairs.has(pairId(c, g)) && accepts(c, g) ? 1 : null;
  pair(confirmed(onItsCard), 'matches');
  pair(confirmed(onOther), 'wrong_card');
  pair(confirmed(notCredit), 'wrong_payment_method');
  pair(byName(7, onItsCard), 'matches');
  pair(INSTALLMENT_WEIGHT, 'matches');
  matchSplits(charges, purchases, backing, used, isRejected);
  pair(byName(7, onOther), 'wrong_card');
  pair(byName(3, notCredit), 'wrong_payment_method');
  pair(byExactAmount(3, onItsCard), 'matches', true);
  pair(byExactAmount(2, onOther), 'wrong_card', true);
  pair(OTHER_AMOUNT_WEIGHT, 'different_amount');

  const refundPairs = pairRefunds(statements, charges, backing);
  const usedPayments = new Set<string>();
  const lines: ReconciledLine[] = [];
  for (const statement of statements) {
    for (const line of statement.lines) {
      const id = `${statement.id}#${line.key}`;
      lines.push(
        verdictOf(
          { id, statement, line },
          backing,
          charges,
          expenses,
          usedPayments,
          input.historyStart,
          decisions.get(id) ?? null,
          refundPairs,
          input.previous?.[statement.id] ?? []
        )
      );
    }
  }

  // Antes de decir que un cobro falta: ¿hay un gasto suelto del mismo valor?
  const toFind = new Map(
    lines
      .filter(
        (l) =>
          !l.decision &&
          !l.expenses.length &&
          (l.verdict === 'unregistered' || l.verdict === 'suspicious')
      )
      .map((l) => [`${l.statementId}#${l.line.key}`, l])
  );
  const possible: Edge[] = [];
  for (const c of charges) {
    if (!toFind.has(c.id)) continue;
    for (const g of purchases) {
      if (used.has(g.id) || isRejected(c, g)) continue;
      if (!sameAmount(c.line.amount, g.amount, c.line.commission > 0)) continue;
      const p = score(c, g, 7);
      if (p !== null) possible.push({ line: c.id, expense: g.id, weight: p });
    }
  }
  const proposed = new Set(used);
  assign(possible).forEach((expenseId, chargeId) => {
    toFind.get(chargeId)!.candidate = byId.get(expenseId)!;
    proposed.add(expenseId);
  });
  return {
    lines,
    leftovers: leftoversOf(
      statements,
      purchases,
      used,
      proposed,
      byId,
      decisions
    ),
  };
}

/**
 * Una compra repartida en varios gastos (mercado en dos categorías) o varias
 * compras del mismo comercio registradas juntas.
 */
function matchSplits(
  charges: Charge[],
  expenses: RegisteredExpense[],
  backing: Map<string, Backing>,
  used: Set<string>,
  isRejected: (c: Charge, g: RegisteredExpense) => boolean
): void {
  const TOLERANCE = 100;
  for (const c of charges) {
    if (backing.has(c.id)) continue;
    const available = expenses.filter(
      (g) =>
        !used.has(g.id) &&
        !isRejected(c, g) &&
        isOnCard(g, c.statement) &&
        g.amount < c.line.amount &&
        Math.abs(daysBetween(c.line.date, g.date)) <= 2
    );
    const group = combination(
      available,
      (g) => g.amount,
      c.line.amount,
      TOLERANCE
    );
    // Al menos uno tiene que nombrar el comercio: sumar lo mismo no basta.
    if (group?.some((g) => sameName(c, g))) {
      backing.set(c.id, { expenses: group, verdict: 'matches' });
      group.forEach((g) => used.add(g.id));
    }
  }
  for (const g of expenses) {
    if (used.has(g.id)) continue;
    const available = charges.filter(
      (c) =>
        !backing.has(c.id) &&
        !isRejected(c, g) &&
        isOnCard(g, c.statement) &&
        sameName(c, g) &&
        c.line.amount < g.amount &&
        Math.abs(daysBetween(c.line.date, g.date)) <= 2
    );
    const group = combination(
      available,
      (c) => c.line.amount,
      g.amount,
      TOLERANCE
    );
    if (
      group &&
      new Set(group.map((c) => words(c.line.description).join(' '))).size === 1
    ) {
      group.forEach((c) =>
        backing.set(c.id, { expenses: [g], verdict: 'matches' })
      );
      used.add(g.id);
    }
  }
}

/** El grupo más pequeño (2 a 4) que suma el total; null si no hay. */
function combination<T>(
  items: T[],
  amount: (x: T) => number,
  total: number,
  tolerance: number
): T[] | null {
  const xs = items.slice(0, 12);
  for (let size = 2; size <= Math.min(4, xs.length); size++) {
    const find = (
      start: number,
      missingCount: number,
      remaining: number
    ): T[] | null => {
      if (missingCount === 0)
        return Math.abs(remaining) <= tolerance ? [] : null;
      for (let i = start; i <= xs.length - missingCount; i++) {
        const v = amount(xs[i]);
        if (v > remaining + tolerance) continue;
        const r = find(i + 1, missingCount - 1, remaining - v);
        if (r) return [xs[i], ...r];
      }
      return null;
    };
    const r = find(0, size, total);
    if (r) return r;
  }
  return null;
}

const REFUND_DAYS = 120;

/**
 * Cada devolución con la compra que anula, en las dos direcciones. Prefiere
 * la compra sin gasto: de dos cobros iguales, es la que sobraba.
 */
function pairRefunds(
  statements: StoredStatement[],
  charges: Charge[],
  backing: Map<string, Backing>
): Map<string, Charge> {
  const pairs = new Map<string, Charge>();
  for (const statement of statements) {
    for (const line of statement.lines) {
      if (line.type !== 'refund') continue;
      const d: Charge = { id: `${statement.id}#${line.key}`, statement, line };
      const name = line.description.replace(REFUND_WORD, ' ');
      const possible = charges.filter((c) => {
        const days = daysBetween(line.date, c.line.date);
        return (
          c.statement.id === statement.id &&
          !pairs.has(c.id) &&
          Math.abs(c.line.amount - line.amount) <= 1 &&
          Math.abs(days) <= REFUND_DAYS &&
          c.line.date <= line.date
        );
      });
      const byName = possible.filter(
        (c) => similarity(c.line.description, name) >= 0.5
      );
      // "REVERSO" a secas no dice de qué: solo vale si hay una sola candidata.
      const usable = byName.length
        ? byName
        : !words(name).length && possible.length === 1
          ? possible
          : [];
      const purchase = usable.find((c) => !backing.has(c.id)) ?? usable[0];
      if (!purchase) continue;
      pairs.set(d.id, purchase);
      pairs.set(purchase.id, d);
    }
  }
  return pairs;
}

function verdictOf(
  c: Charge,
  backing: Map<string, Backing>,
  charges: Charge[],
  expenses: RegisteredExpense[],
  usedPayments: Set<string>,
  historyStart: string | null,
  decision: DecisionType | null,
  refundPairs: Map<string, Charge>,
  previous: StatementLine[][]
): ReconciledLine {
  const { statement, line } = c;
  const alerts = lineAlerts(line, statement);
  const r = backing.get(c.id);
  const base = {
    statementId: statement.id,
    line,
    amountDue: amountDue(line),
    expenses: r?.expenses ?? [],
    candidate: null,
    amountOnly: r?.amountOnly ?? false,
    alerts,
    decision,
  };

  if (line.type === 'payment') {
    const record =
      statement.paymentCategoryId &&
      expenses.find(
        (g) =>
          g.categoryId === statement.paymentCategoryId &&
          !usedPayments.has(g.id) &&
          sameAmount(line.amount, g.amount) &&
          Math.abs(daysBetween(line.date, g.date)) <= 7
      );
    if (record) {
      usedPayments.add(record.id);
      return { ...base, verdict: 'payment', expenses: [record] };
    }
    if (statement.paymentCategoryId) {
      alerts.push({
        type: 'unregistered_payment',
        serious: false,
        text: 'El banco te abonó este valor y no tienes un pago igual registrado.',
      });
    }
    return { ...base, verdict: 'payment' };
  }
  if (line.type === 'refund') {
    const purchase = refundPairs.get(c.id);
    const registered = purchase
      ? (backing.get(purchase.id)?.expenses ?? [])
      : [];
    if (registered.length) {
      alerts.push({
        type: 'refunded_expense',
        serious: false,
        text: `Te devolvieron "${registered[0].description}" y el gasto sigue registrado. Si ya no lo gastaste, bórralo.`,
      });
    }
    return { ...base, verdict: 'refund', expenses: registered };
  }
  if (!isCharge(line)) {
    if (line.fee === 'overdue_balance' && statement.paymentCategoryId) {
      const paid = expenses.filter(
        (g) =>
          g.categoryId === statement.paymentCategoryId &&
          g.date >= statement.start &&
          g.date <= statement.cutoff
      );
      const total = paid.reduce((s, g) => s + g.amount, 0);
      if (total > 0 && alerts[0]) {
        alerts[0].text = `Registraste ${formatPesos(total)} de pago el ${shortDate(paid[0].date)}, y el banco dice que no recibió. Pide que lo apliquen.`;
      }
      return { ...base, verdict: 'bank_fee', expenses: paid };
    }
    const next = feeAlert(line, previous);
    if (next) alerts.push(next);
    return { ...base, verdict: 'bank_fee' };
  }

  // Sin gasto registrado y devuelta por el banco: una cosa tapa la otra.
  const refundOf = refundPairs.get(c.id);
  if (!r && refundOf) {
    return {
      ...base,
      verdict: 'matches',
      alerts: [
        {
          type: 'refunded',
          serious: false,
          text: `El banco te la devolvió el ${shortDate(refundOf.line.date)}.`,
        },
      ],
    };
  }

  // Doble cobro: mismo comercio y valor, casi el mismo día, en cualquier tarjeta.
  if (!r && (line.installment ?? 1) <= 1) {
    const name = words(line.description).join(' ') || line.description;
    const same = charges.filter(
      (x) =>
        x.line.amount === line.amount &&
        !refundPairs.has(x.id) &&
        (x.line.installment ?? 1) <= 1 &&
        (words(x.line.description).join(' ') || x.line.description) === name &&
        almostSameDay(x.line.date, line.date)
    );
    if (same.length > 1) {
      alerts.unshift({
        type: 'double_charge',
        serious: true,
        text: doubleChargeText(
          same.map((x) => x.line.date),
          same.filter((x) => backing.has(x.id)).length
        ),
      });
    }
  }

  const odd = alerts.some(
    (a) => a.type === 'high_interest' || a.type === 'wrong_installment'
  );
  let verdict: Verdict;
  if (r && !(odd && r.verdict === 'matches')) verdict = r.verdict;
  else if (odd || alerts.some((a) => a.serious)) verdict = 'suspicious';
  else if (historyStart === null || line.date < historyStart)
    verdict = 'no_history';
  else verdict = 'unregistered';
  return { ...base, verdict };
}

/** Gastos puestos en una tarjeta que su extracto no cobra. */
function leftoversOf(
  statements: StoredStatement[],
  expenses: RegisteredExpense[],
  used: Set<string>,
  proposed: Set<string>,
  byId: Map<string, RegisteredExpense>,
  decisions: Map<string, DecisionType>
): LeftoverExpense[] {
  const matched = [...used].map((id) => byId.get(id)!).filter(Boolean);
  const seen = new Set<string>();
  const leftovers: LeftoverExpense[] = [];
  for (const e of statements) {
    for (const g of expenses) {
      if (proposed.has(g.id) || seen.has(g.id) || !isOnCard(g, e)) continue;
      if (g.date < e.start || g.date > e.cutoff) continue;
      seen.add(g.id);
      const twin =
        matched.find(
          (x) =>
            x.amount === g.amount &&
            similarity(nameOf(x), nameOf(g)) >= 0.5 &&
            Math.abs(daysBetween(x.date, g.date)) <= 3
        ) ?? null;
      const key = `expense|${g.id}`;
      leftovers.push({
        statementId: e.id,
        expense: g,
        twin,
        type: twin ? 'duplicate' : 'not_charged',
        key,
        decision: decisions.get(`${e.id}#${key}`) ?? null,
      });
    }
  }
  return leftovers;
}

const UNRESOLVED: Verdict[] = [
  'wrong_card',
  'wrong_payment_method',
  'different_amount',
  'unregistered',
  'suspicious',
];

export const isNewFee = (l: ReconciledLine) =>
  l.alerts.some((a) => a.type === 'new_fee');

/** Lo que espera una acción del dueño. */
export function isPending(l: ReconciledLine): boolean {
  if (l.decision) return false;
  return (
    UNRESOLVED.includes(l.verdict) || l.line.type === 'late' || isNewFee(l)
  );
}

export const isPendingLeftover = (s: LeftoverExpense) => s.decision === null;
