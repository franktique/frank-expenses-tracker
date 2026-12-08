import { sql } from '@/lib/db';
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

interface MonthAcc {
  periodIds: string[];
  income: number;
  categories: Map<string, { budget: number; spent: number }>;
}

/** Solo lectura: presupuesto y gasto real de los periodos que caen en el plan (R13). */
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

    // Presupuesto: todos los métodos de pago.
    const budgets = (await sql`
      SELECT b.period_id, b.category_id, SUM(b.expected_amount)::text AS budget
      FROM budgets b
      WHERE b.period_id = ANY(${periodIds}::uuid[])
      GROUP BY b.period_id, b.category_id
    `) as DbRow[];
    // Gasto: todos los métodos, sin pendientes ni transferencias (FR-027).
    const expenses = (await sql`
      SELECT e.period_id, e.category_id, SUM(e.amount)::text AS spent
      FROM expenses e
      WHERE e.period_id = ANY(${periodIds}::uuid[])
        AND (e.pending IS NULL OR e.pending = false)
        AND e.destination_fund_id IS NULL
      GROUP BY e.period_id, e.category_id
    `) as DbRow[];
    const incomes = (await sql`
      SELECT i.period_id, SUM(i.amount)::text AS income_total
      FROM incomes i
      WHERE i.period_id = ANY(${periodIds}::uuid[])
      GROUP BY i.period_id
    `) as DbRow[];

    const catOf = (mk: number, categoryId: string) => {
      const acc = months.get(mk)!;
      let c = acc.categories.get(categoryId);
      if (!c) {
        c = { budget: 0, spent: 0 };
        acc.categories.set(categoryId, c);
      }
      return c;
    };
    for (const r of budgets) {
      const mk = monthOfPeriod.get(String(r.period_id));
      if (mk !== undefined)
        catOf(mk, String(r.category_id)).budget += toCents(r.budget);
    }
    for (const r of expenses) {
      const mk = monthOfPeriod.get(String(r.period_id));
      if (mk !== undefined)
        catOf(mk, String(r.category_id)).spent += toCents(r.spent);
    }
    for (const r of incomes) {
      const mk = monthOfPeriod.get(String(r.period_id));
      if (mk !== undefined) months.get(mk)!.income += toCents(r.income_total);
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
              budget: centsToDecimalString(c.budget),
              spent: centsToDecimalString(c.spent),
            })
          ),
        };
      });

    return NextResponse.json({ months: out, warnings });
  } catch (error) {
    return internalError(error);
  }
}
