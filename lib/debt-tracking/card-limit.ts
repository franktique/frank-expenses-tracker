export interface CardLimitInput {
  /** Cupo total en pesos; null o 0 significa que no hay cupo registrado. */
  limit: number | null;
  /** Suma de `saldo_actual` de las deudas activas de la tarjeta. */
  debtsBalance: number;
  /** Extracto más reciente de la tarjeta, si lo hay. */
  statement: { totalBalance: number; cutoff: string } | null;
}

export interface CardLimitSummary {
  limit: number | null;
  balance: number;
  balanceSource: 'statement' | 'debts';
  balanceCutoff: string | null;
  available: number | null;
  usedPercent: number | null;
  overLimit: boolean;
  debtsBalance: number;
  debtsDifference: number | null;
}

/**
 * Saldo, cupo disponible y porcentaje usado de una tarjeta. El saldo del
 * extracto manda sobre el de las deudas registradas.
 */
export function cardLimitSummary({
  limit,
  debtsBalance,
  statement,
}: CardLimitInput): CardLimitSummary {
  const effectiveLimit = limit && limit > 0 ? limit : null;
  const statementBalance = statement
    ? Math.round(statement.totalBalance)
    : null;
  const balance = statementBalance ?? debtsBalance;
  return {
    limit: effectiveLimit,
    balance,
    balanceSource: statement ? 'statement' : 'debts',
    balanceCutoff: statement ? statement.cutoff : null,
    available: effectiveLimit === null ? null : effectiveLimit - balance,
    usedPercent:
      effectiveLimit === null
        ? null
        : Math.round((balance / effectiveLimit) * 100),
    overLimit: effectiveLimit !== null && balance > effectiveLimit,
    debtsBalance,
    debtsDifference:
      statementBalance === null ? null : debtsBalance - statementBalance,
  };
}

export interface CardSummaryCard {
  id: string;
  bank_name: string;
  franchise: string;
  last_four_digits: string;
  is_active: boolean;
  cutoff_day: number | null;
  credit_limit: number | null;
}

export interface StatementSummary {
  id: string;
  bank: string;
  lastFour: string;
  cutoff: string;
  start: string;
  dueDate: string | null;
  paymentMonth: number;
  paymentYear: number;
  totalPayment: number;
  minimumPayment: number;
  totalBalance: number;
  totalBalanceSource: 'printed' | 'computed';
  paymentCategoryId: string | null;
  sumChecksOk: boolean;
}

export interface CardSummary {
  card: CardSummaryCard;
  debts_count: number;
  limit: CardLimitSummary;
  statements: StatementSummary[];
}

export const LIMIT_NOT_INTEGER = 'El cupo debe ser un número entero';
export const LIMIT_NEGATIVE = 'El cupo no puede ser negativo';

export type LimitParse =
  | { ok: true; value: number | null }
  | { ok: false; error: string };

/**
 * Lee el cupo escrito por la persona: dígitos, con `.` como separador de
 * miles. Vacío o 0 significa sin cupo (`null`).
 */
export function parseLimitInput(text: string): LimitParse {
  const trimmed = text.trim();
  if (trimmed === '') return { ok: true, value: null };
  if (/^-\d+(\.\d{3})*$/.test(trimmed)) {
    return { ok: false, error: LIMIT_NEGATIVE };
  }
  if (!/^\d+$/.test(trimmed) && !/^\d{1,3}(\.\d{3})+$/.test(trimmed)) {
    return { ok: false, error: LIMIT_NOT_INTEGER };
  }
  const value = Number(trimmed.replace(/\./g, ''));
  if (!Number.isSafeInteger(value)) {
    return { ok: false, error: LIMIT_NOT_INTEGER };
  }
  return { ok: true, value: value === 0 ? null : value };
}

interface VisibleCardEntry {
  card: { is_active: boolean; bank_name: string; last_four_digits: string };
  debts_count: number;
  statements: unknown[];
}

/**
 * Tarjetas que se muestran: las activas, y las inactivas solo si tienen
 * deudas o extractos. Primero las activas, luego por banco y últimos dígitos.
 */
export function visibleCards<T extends VisibleCardEntry>(entries: T[]): T[] {
  return entries
    .filter(
      (e) => e.card.is_active || e.debts_count > 0 || e.statements.length > 0
    )
    .sort(
      (a, b) =>
        Number(b.card.is_active) - Number(a.card.is_active) ||
        a.card.bank_name.localeCompare(b.card.bank_name) ||
        a.card.last_four_digits.localeCompare(b.card.last_four_digits)
    );
}
