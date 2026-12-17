import { parseDecimalToCents } from './money';
import {
  PAYMENT_TYPES,
  type MonthKey,
  type PaymentType,
} from '@/types/columnar-plan';
import { cellKey, domCellId, type CellSlot } from './cell-key';

/** Respuesta de `GET /api/columnar-plans/[id]/actuals`. */
export interface ActualsResponse {
  months: {
    monthKey: MonthKey;
    periodId: string;
    incomeTotal: string;
    categories: {
      categoryId: string;
      budgetDebit: string;
      budgetCredit: string;
      spentDebit: string;
      spentCredit: string;
    }[];
  }[];
  warnings: string[];
}

/** Valores reales de una celda, en centavos. `diff` = simulado − presupuesto real de la misma subcolumna. */
export interface ActualCell {
  budget: number;
  spent: number;
  diff: number;
}

export interface ColumnarComparison {
  /** `domCellId(rowId, monthKey, slot)` para `debit`, `credit` y `total`; ausencia = mes sin periodo real. */
  byCell: ReadonlyMap<string, ActualCell>;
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
    /** `cellKey(rowId, monthKey, paymentType)` → centavos simulados */
    cells: ReadonlyMap<string, number>;
  }
): ColumnarComparison {
  const byCell = new Map<string, ActualCell>();
  const incomeByMonth = new Map<MonthKey, number>();
  for (const month of actuals.months) {
    incomeByMonth.set(month.monthKey, cents(month.incomeTotal));
    const real = new Map(month.categories.map((c) => [c.categoryId, c]));
    plan.categoryRowIds.forEach((rowId, categoryId) => {
      const r = real.get(categoryId);
      const budget: Record<PaymentType, number> = {
        debit: r ? cents(r.budgetDebit) : 0,
        credit: r ? cents(r.budgetCredit) : 0,
      };
      const spent: Record<PaymentType, number> = {
        debit: r ? cents(r.spentDebit) : 0,
        credit: r ? cents(r.spentCredit) : 0,
      };
      const simulated = (pt: PaymentType) =>
        plan.cells.get(cellKey(rowId, month.monthKey, pt)) ?? 0;
      const put = (slot: CellSlot, cell: ActualCell) =>
        byCell.set(domCellId(rowId, month.monthKey, slot), cell);

      for (const pt of PAYMENT_TYPES) {
        put(pt, {
          budget: budget[pt],
          spent: spent[pt],
          diff: simulated(pt) - budget[pt],
        });
      }
      const totalBudget = budget.debit + budget.credit;
      put('total', {
        budget: totalBudget,
        spent: spent.debit + spent.credit,
        diff: simulated('debit') + simulated('credit') - totalBudget,
      });
    });
  }
  return { byCell, incomeByMonth };
}
