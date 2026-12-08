import { parseDecimalToCents } from './money';
import type { MonthKey } from '@/types/columnar-plan';

/** Respuesta de `GET /api/columnar-plans/[id]/actuals`. */
export interface ActualsResponse {
  months: {
    monthKey: MonthKey;
    periodId: string;
    incomeTotal: string;
    categories: { categoryId: string; budget: string; spent: string }[];
  }[];
  warnings: string[];
}

/** Valores reales de una celda, en centavos. `diff` = simulado − presupuesto real. */
export interface ActualCell {
  budget: number;
  spent: number;
  diff: number;
}

export interface ColumnarComparison {
  /** `${rowId}:${monthKey}`; ausencia = mes sin periodo real. */
  byRowMonth: ReadonlyMap<string, ActualCell>;
  /** monthKey → ingreso real; ausencia = mes sin periodo real. */
  incomeByMonth: ReadonlyMap<MonthKey, number>;
}

const cents = (s: string) =>
  parseDecimalToCents(s, { allowNegative: true }) ?? 0;

export function buildComparison(
  actuals: ActualsResponse,
  plan: {
    /** categoryId → id de la fila de gastos del plan */
    categoryRowIds: ReadonlyMap<string, string>;
    /** `${rowId}:${monthKey}` → centavos simulados */
    cells: ReadonlyMap<string, number>;
  }
): ColumnarComparison {
  const byRowMonth = new Map<string, ActualCell>();
  const incomeByMonth = new Map<MonthKey, number>();
  for (const month of actuals.months) {
    incomeByMonth.set(month.monthKey, cents(month.incomeTotal));
    const real = new Map(month.categories.map((c) => [c.categoryId, c]));
    plan.categoryRowIds.forEach((rowId, categoryId) => {
      const r = real.get(categoryId);
      const budget = r ? cents(r.budget) : 0;
      const spent = r ? cents(r.spent) : 0;
      const key = `${rowId}:${month.monthKey}`;
      byRowMonth.set(key, {
        budget,
        spent,
        diff: (plan.cells.get(key) ?? 0) - budget,
      });
    });
  }
  return { byRowMonth, incomeByMonth };
}
