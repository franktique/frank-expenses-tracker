import { sql } from '@/lib/db';
import type { PaymentType } from '@/types/columnar-plan';

type DbRow = Record<string, any>;

/** Monto por periodo, categoría y tipo de pago (decimal como texto). */
export interface PaymentTypeAmount {
  periodId: string;
  categoryId: string;
  paymentType: PaymentType;
  amount: string;
}

export interface PeriodIncomeTotal {
  periodId: string;
  amount: string;
}

export interface IncomeByDescription {
  name: string;
  amount: string;
}

/**
 * Única definición de la clasificación: `credit` es Crédito; efectivo, débito
 * y cualquier otro método (o vacío) es Débito.
 */
const toPaymentType = (method: unknown): PaymentType =>
  method === 'credit' ? 'credit' : 'debit';

const toAmount = (row: DbRow): PaymentTypeAmount => ({
  periodId: String(row.period_id),
  categoryId: String(row.category_id),
  paymentType: toPaymentType(row.bucket),
  amount: String(row.amount ?? '0'),
});

/** Presupuesto por categoría y tipo de pago de los periodos dados. */
export async function fetchBudgetsByPaymentType(
  periodIds: string[]
): Promise<PaymentTypeAmount[]> {
  if (periodIds.length === 0) return [];
  const rows = (await sql`
    SELECT b.period_id, b.category_id,
      CASE WHEN b.payment_method = 'credit' THEN 'credit' ELSE 'debit' END AS bucket,
      SUM(b.expected_amount)::text AS amount
    FROM budgets b
    WHERE b.period_id = ANY(${periodIds}::uuid[])
    GROUP BY b.period_id, b.category_id, bucket
  `) as DbRow[];
  return rows.map(toAmount);
}

/**
 * Gasto real por categoría y tipo de pago: todos los métodos, sin pendientes
 * ni transferencias entre fondos.
 */
export async function fetchActualSpendingByPaymentType(
  periodIds: string[]
): Promise<PaymentTypeAmount[]> {
  if (periodIds.length === 0) return [];
  const rows = (await sql`
    SELECT e.period_id, e.category_id,
      CASE WHEN e.payment_method = 'credit' THEN 'credit' ELSE 'debit' END AS bucket,
      SUM(e.amount)::text AS amount
    FROM expenses e
    WHERE e.period_id = ANY(${periodIds}::uuid[])
      AND (e.pending IS NULL OR e.pending = false)
      AND e.destination_fund_id IS NULL
    GROUP BY e.period_id, e.category_id, bucket
  `) as DbRow[];
  return rows.map(toAmount);
}

/** Ingreso total de cada periodo. */
export async function fetchIncomeTotals(
  periodIds: string[]
): Promise<PeriodIncomeTotal[]> {
  if (periodIds.length === 0) return [];
  const rows = (await sql`
    SELECT i.period_id, SUM(i.amount)::text AS amount
    FROM incomes i
    WHERE i.period_id = ANY(${periodIds}::uuid[])
    GROUP BY i.period_id
  `) as DbRow[];
  return rows.map((r) => ({
    periodId: String(r.period_id),
    amount: String(r.amount ?? '0'),
  }));
}

/** Ingresos de un periodo agrupados por descripción. */
export async function fetchIncomesByDescription(
  periodId: string
): Promise<IncomeByDescription[]> {
  const rows = (await sql`
    SELECT description AS name, SUM(amount)::text AS amount
    FROM incomes
    WHERE period_id = ${periodId}::uuid
    GROUP BY description
    ORDER BY description
  `) as DbRow[];
  return rows.map((r) => ({
    name: String(r.name),
    amount: String(r.amount ?? '0'),
  }));
}
