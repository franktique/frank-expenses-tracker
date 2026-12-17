/** Tipos de la conciliación de extractos. Montos en pesos (COP). */

export type Bank = 'nu' | 'falabella' | 'davivienda';

export const BANK_LABELS: Record<Bank, string> = {
  nu: 'Nu',
  falabella: 'Banco Falabella',
  davivienda: 'Davivienda',
};

export type LineType =
  | 'purchase'
  | 'cash_advance'
  | 'fee'
  | 'late'
  | 'payment'
  | 'refund';

export type FeeType =
  | 'interest'
  | 'late_interest'
  | 'overdue_balance'
  | 'handling_fee'
  | 'insurance'
  | 'other';

/** Una línea del extracto tal como la cobra el banco. */
export interface StatementLine {
  /** Estable entre recargas del mismo extracto. */
  key: string;
  type: LineType;
  fee?: FeeType;
  /** YYYY-MM-DD. */
  date: string;
  description: string;
  /** Valor total de la compra (o del pago / cargo). */
  amount: number;
  installment: number | null;
  installments: number | null;
  /** Capital que se cobra este mes (0 si ya se pagó por adelantado). */
  principal: number;
  /** Interés que se cobra este mes EN esta línea. */
  interest: number;
  /** Interés informado por el banco pero cobrado en otra línea. */
  reportedInterest?: number;
  /** Comisión por cambio de moneda cobrada este mes. */
  commission: number;
  balance: number;
  /** Tasa como la imprime el banco: M.V. en Nu, E.A. en los demás. */
  rate: number | null;
  /** Abonada antes del corte: no suma al pago del mes. */
  prepaid?: boolean;
}

/** Comparación de una suma de líneas contra el total impreso. */
export interface SumCheck {
  name: string;
  computed: number;
  printed: number;
  matches: boolean;
}

export interface ForeignSection {
  type: 'loan' | 'savings';
  label: string;
  amount: number | null;
  dueDate: string | null;
}

export interface ParsedStatement {
  bank: Bank;
  holder: string;
  lastFour: string;
  /** Todos los números impresos (física, virtual). */
  numbers: string[];
  start: string;
  cutoff: string;
  /** null cuando el banco imprime INMEDIATO. */
  dueDate: string | null;
  minimumPayment: number;
  totalPayment: number;
  /** Deuda total de la tarjeta al corte. */
  totalBalance: number;
  /** `printed` si el banco la imprime; `computed` si se calculó. */
  totalBalanceSource: 'printed' | 'computed';
  status: string | null;
  lines: StatementLine[];
  sumChecks: SumCheck[];
  foreignSections: ForeignSection[];
}

export interface StoredStatement extends ParsedStatement {
  id: string;
  creditCardId: string | null;
  /** Tarjetas de la app que son esta misma (física y virtual). */
  cardIds: string[];
  paymentCategoryId: string | null;
  paymentMonth: number;
  paymentYear: number;
}

export interface RegisteredExpense {
  id: string;
  date: string;
  description: string;
  store: string | null;
  amount: number;
  method: string;
  creditCardId: string | null;
  categoryId: string;
  category: string;
  period: string;
  isPending: boolean;
}

export type Verdict =
  | 'matches'
  | 'wrong_card'
  | 'wrong_payment_method'
  | 'different_amount'
  | 'unregistered'
  | 'suspicious'
  | 'bank_fee'
  | 'no_history'
  | 'payment'
  | 'refund';

export type FixType =
  | 'move_card'
  | 'to_credit'
  | 'amount'
  | 'register'
  | 'delete_duplicate';

export type AuditState = 'pending' | 'resolved' | 'ignored' | 'to_claim' | 'ok';

export type AlertType =
  | 'double_charge'
  | 'unnamed_merchant'
  | 'high_interest'
  | 'wrong_installment'
  | 'deferred'
  | 'late'
  | 'overdue_balance'
  | 'cash_advance'
  | 'unregistered_payment'
  | 'refunded'
  | 'refunded_expense'
  | 'new_fee';

export interface Alert {
  type: AlertType;
  text: string;
  /** Hace que una línea sin respaldo pase a "sospechoso". */
  serious: boolean;
}

export type DecisionType = 'correct' | 'disputed';
/** Las dos últimas son de una pareja cobro y gasto, no cierran el cobro. */
export type StoredDecision = DecisionType | 'is_match' | 'not_match';

export interface ReconciledLine {
  statementId: string;
  line: StatementLine;
  verdict: Verdict;
  /** Lo que esta línea pone en el pago del mes. */
  amountDue: number;
  expenses: RegisteredExpense[];
  /** Un gasto libre del mismo valor que podría ser este cobro. */
  candidate: RegisteredExpense | null;
  /** El gasto coincide en valor y fecha, pero el nombre es otro. */
  amountOnly: boolean;
  alerts: Alert[];
  decision: DecisionType | null;
}

export type LeftoverType = 'not_charged' | 'duplicate';

/** Gasto registrado en una tarjeta que ningún extracto cobra. */
export interface LeftoverExpense {
  statementId: string;
  expense: RegisteredExpense;
  type: LeftoverType;
  /** El otro gasto igual, que sí cobran. */
  twin: RegisteredExpense | null;
  key: string;
  decision: DecisionType | null;
}

export interface ReconciliationResult {
  lines: ReconciledLine[];
  leftovers: LeftoverExpense[];
}

export interface CardBudget {
  expected: number;
  paid: number;
}

export interface AppCard {
  id: string;
  bank: string;
  lastFour: string;
  active: boolean;
}

/** Lo que entrega GET /api/conciliacion. */
export interface ReconciliationResponse {
  period: { id: string; name: string; month: number; year: number } | null;
  statements: StoredStatement[];
  result: ReconciliationResult;
  cards: AppCard[];
  /** Por categoría de pago, en este período. */
  budgets: Record<string, CardBudget>;
  /** `${extractoId}#${key}` -> categoría probable del gasto. */
  suggestions: Record<string, string>;
  /** `${extractoId}#${key}` -> arreglo que la app ya aplicó. */
  fixes: Record<string, FixType>;
  /** Otros meses de pago que ya tienen extractos. */
  otherMonths: { month: number; year: number; count: number }[];
}
