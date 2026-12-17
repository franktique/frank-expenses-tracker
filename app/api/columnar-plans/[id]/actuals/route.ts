import { sql } from '@/lib/db';
import {
  fetchActualSpendingByPaymentType,
  fetchBudgetsByPaymentType,
  fetchIncomeTotals,
} from '@/lib/columnar-plan/actual-amounts';
import {
  apiError,
  internalError,
  parsePlanId,
} from '@/lib/columnar-plan/api-errors';
import {
  centsToDecimalString,
  parseDecimalToCents,
} from '@/lib/columnar-plan/money';
import { NextResponse } from 'next/server';

type Ctx = { params: Promise<{ id: string }> };
type DbRow = Record<string, any>;

const toCents = (raw: unknown) =>
  parseDecimalToCents(String(raw ?? '0'), { allowNegative: true }) ?? 0;

interface CategoryAcc {
  budgetDebit: number;
  budgetCredit: number;
  spentDebit: number;
  spentCredit: number;
}

interface MonthAcc {
  periodIds: string[];
  income: number;
  categories: Map<string, CategoryAcc>;
}

/** Solo lectura: presupuesto y gasto real, en Débito y Crédito, de los periodos que caen en el plan. */
export async function GET(_request: Request, { params }: Ctx) {
  try {
    const parsedId = parsePlanId((await params).id);
    if (!parsedId.ok) return parsedId.response;

    const plans = (await sql`
      SELECT start_month_key, month_count FROM columnar_plans
      WHERE id = ${parsedId.id}
    `) as DbRow[];
    if (plans.length === 0) return apiError(404, 'PLAN_NOT_FOUND');
    const first = Number(plans[0].start_month_key);
    const last = first + Number(plans[0].month_count) - 1;

    // periods.month ya es 0–11: el cruce no lleva ±1 (R1).
    const periods = (await sql`
      SELECT p.id, (p.year * 12 + p.month) AS month_key
      FROM periods p
      WHERE (p.year * 12 + p.month) BETWEEN ${first} AND ${last}
      ORDER BY month_key, p.id
    `) as DbRow[];

    const warnings: string[] = [];
    if (periods.length === 0)
      return NextResponse.json({ months: [], warnings });

    const periodIds = periods.map((p) => String(p.id));
    const monthOfPeriod = new Map<string, number>();
    const months = new Map<number, MonthAcc>();
    for (const p of periods) {
      const mk = Number(p.month_key);
      monthOfPeriod.set(String(p.id), mk);
      const acc = months.get(mk);
      if (acc) acc.periodIds.push(String(p.id));
      else
        months.set(mk, {
          periodIds: [String(p.id)],
          income: 0,
          categories: new Map(),
        });
    }

    const [budgets, spending, incomes] = await Promise.all([
      fetchBudgetsByPaymentType(periodIds),
      fetchActualSpendingByPaymentType(periodIds),
      fetchIncomeTotals(periodIds),
    ]);

    const catOf = (mk: number, categoryId: string) => {
      const acc = months.get(mk)!;
      let c = acc.categories.get(categoryId);
      if (!c) {
        c = { budgetDebit: 0, budgetCredit: 0, spentDebit: 0, spentCredit: 0 };
        acc.categories.set(categoryId, c);
      }
      return c;
    };
    for (const r of budgets) {
      const mk = monthOfPeriod.get(r.periodId);
      if (mk === undefined) continue;
      const c = catOf(mk, r.categoryId);
      if (r.paymentType === 'credit') c.budgetCredit += toCents(r.amount);
      else c.budgetDebit += toCents(r.amount);
    }
    for (const r of spending) {
      const mk = monthOfPeriod.get(r.periodId);
      if (mk === undefined) continue;
      const c = catOf(mk, r.categoryId);
      if (r.paymentType === 'credit') c.spentCredit += toCents(r.amount);
      else c.spentDebit += toCents(r.amount);
    }
    for (const r of incomes) {
      const mk = monthOfPeriod.get(r.periodId);
      if (mk !== undefined) months.get(mk)!.income += toCents(r.amount);
    }

    const out = Array.from(months.entries())
      .sort(([a], [b]) => a - b)
      .map(([monthKey, acc]) => {
        if (acc.periodIds.length > 1) {
          warnings.push(`DUPLICATE_PERIOD:${monthKey}`);
        }
        return {
          monthKey,
          periodId: acc.periodIds[0],
          incomeTotal: centsToDecimalString(acc.income),
          categories: Array.from(acc.categories.entries()).map(
            ([categoryId, c]) => ({
              categoryId,
              budgetDebit: centsToDecimalString(c.budgetDebit),
              budgetCredit: centsToDecimalString(c.budgetCredit),
              spentDebit: centsToDecimalString(c.spentDebit),
              spentCredit: centsToDecimalString(c.spentCredit),
            })
          ),
        };
      });

    return NextResponse.json({ months: out, warnings });
  } catch (error) {
    return internalError(error);
  }
}
