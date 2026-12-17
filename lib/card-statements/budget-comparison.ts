import type { CardBudget, StoredStatement } from '@/types/card-statements';

export interface BudgetComparison {
  categoryId: string;
  statementIds: string[];
  /** Suma de los pagos totales de los extractos del grupo. */
  totalPayment: number;
  /** Suma de los pagos mínimos de los extractos del grupo. */
  minimumPayment: number;
  period: { id: string; name: string } | null;
  /** Presupuestado en la categoría; null sin periodo. */
  expected: number | null;
  /** Gastado en la categoría en el periodo; null sin periodo. */
  paid: number | null;
  /** Presupuestado menos pago total (negativo: no alcanza). */
  diffTotal: number | null;
  /** Presupuestado menos pago mínimo (negativo: no alcanza). */
  diffMinimum: number | null;
  /** Lo que falta por pagar del total, sin bajar de cero. */
  remainingTotal: number | null;
  /** Lo que falta por pagar del mínimo, sin bajar de cero. */
  remainingMinimum: number | null;
}

type StatementLike = Pick<
  StoredStatement,
  | 'id'
  | 'paymentCategoryId'
  | 'paymentMonth'
  | 'paymentYear'
  | 'totalPayment'
  | 'minimumPayment'
>;

/**
 * Pago total y mínimo de los extractos que vencen en el mismo mes y se pagan
 * con la misma categoría, frente a lo presupuestado y lo gastado en esa
 * categoría. Devuelve null mientras no hay categoría de pago.
 */
export function compareWithBudget(
  statements: StatementLike[],
  budgets: Record<string, CardBudget>,
  categoryId: string | null,
  context: {
    period: { id: string; name: string } | null;
    month: number;
    year: number;
  }
): BudgetComparison | null {
  if (categoryId === null) return null;
  const group = statements.filter(
    (e) =>
      e.paymentCategoryId === categoryId &&
      e.paymentMonth === context.month &&
      e.paymentYear === context.year
  );
  const totalPayment = group.reduce((sum, e) => sum + e.totalPayment, 0);
  const minimumPayment = group.reduce((sum, e) => sum + e.minimumPayment, 0);
  const budget = context.period ? budgets[categoryId] : undefined;
  const { period } = context;
  if (!budget) {
    return {
      categoryId,
      statementIds: group.map((e) => e.id),
      totalPayment,
      minimumPayment,
      period,
      expected: null,
      paid: null,
      diffTotal: null,
      diffMinimum: null,
      remainingTotal: null,
      remainingMinimum: null,
    };
  }
  return {
    categoryId,
    statementIds: group.map((e) => e.id),
    totalPayment,
    minimumPayment,
    period,
    expected: budget.expected,
    paid: budget.paid,
    diffTotal: budget.expected - totalPayment,
    diffMinimum: budget.expected - minimumPayment,
    remainingTotal: Math.max(0, totalPayment - budget.paid),
    remainingMinimum: Math.max(0, minimumPayment - budget.paid),
  };
}
