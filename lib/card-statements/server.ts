import { sql } from '@/lib/db';
import type { PeriodRow } from '@/lib/period-resolver';
import type {
  StoredDecision,
  StoredStatement,
  ParsedStatement,
  RegisteredExpense,
  StatementLine,
  CardBudget,
  ReconciliationResponse,
  AppCard,
  FixType,
} from '@/types/card-statements';
import { reconcile } from './matching';
import { paymentMonthOf, addDays } from './format';
import { similarity } from './similarity';
import { paymentCategory, cardsOf } from './links';
import { totalBalanceOf } from './balance';
import { isMissingTable } from './tables';

const MARGIN_DAYS = 15;

export async function loadCards(): Promise<AppCard[]> {
  const rows = await sql`
    SELECT id, bank_name, last_four_digits, is_active
    FROM credit_cards ORDER BY bank_name, last_four_digits
  `;
  return rows.map((f: any) => ({
    id: f.id,
    bank: f.bank_name,
    lastFour: f.last_four_digits,
    active: f.is_active,
  }));
}

export function toStatement(row: any, cards: AppCard[]): StoredStatement {
  const data = row.data as ParsedStatement;
  const sameCards = cardsOf(data, cards).map((t) => t.id);
  const chosen: string | null = row.credit_card_id ?? sameCards[0] ?? null;
  return {
    ...data,
    ...totalBalanceOf(data),
    id: row.id,
    creditCardId: chosen,
    // Si el dueño eligió otra tarjeta, su elección manda.
    cardIds: chosen && !sameCards.includes(chosen) ? [chosen] : sameCards,
    paymentCategoryId: row.payment_category_id,
    paymentMonth: row.payment_month,
    paymentYear: row.payment_year,
  };
}

/** Guarda o reemplaza el extracto de esa tarjeta y ese corte. */
export async function saveStatement(
  parsed: ParsedStatement,
  /** Tarjeta que el dueño confirmó a mano; manda sobre la que se adivina. */
  confirmedCardId: string | null = null
): Promise<{ id: string; replaced: boolean; month: number; year: number }> {
  const { month, year } = paymentMonthOf(parsed.dueDate, parsed.cutoff);
  const card = cardsOf(parsed, await loadCards())[0]?.id ?? null;

  // La categoría elegida el mes pasado para esta tarjeta vale más que adivinar.
  const [prior] = await sql`
    SELECT payment_category_id, credit_card_id FROM card_statements
    WHERE bank = ${parsed.bank} AND last_four_digits = ${parsed.lastFour}
      AND payment_category_id IS NOT NULL
    ORDER BY cutoff_date DESC LIMIT 1
  `;
  const categories = await sql`SELECT id, name FROM categories`;
  const category =
    prior?.payment_category_id ?? paymentCategory(parsed, categories as any);

  const [existing] = await sql`
    SELECT id FROM card_statements
    WHERE bank = ${parsed.bank} AND last_four_digits = ${parsed.lastFour}
      AND cutoff_date = ${parsed.cutoff}
  `;
  const data = JSON.stringify(parsed);
  const [row] = await sql`
    INSERT INTO card_statements
      (bank, last_four_digits, cutoff_date, payment_month, payment_year, credit_card_id, payment_category_id, data)
    VALUES
      (${parsed.bank}, ${parsed.lastFour}, ${parsed.cutoff}, ${month}, ${year},
       ${confirmedCardId ?? prior?.credit_card_id ?? card}, ${category}, ${data}::jsonb)
    ON CONFLICT (bank, last_four_digits, cutoff_date) DO UPDATE SET
      data = EXCLUDED.data,
      payment_month = EXCLUDED.payment_month,
      payment_year = EXCLUDED.payment_year,
      credit_card_id = CASE WHEN ${confirmedCardId !== null}::boolean
        THEN EXCLUDED.credit_card_id
        ELSE COALESCE(card_statements.credit_card_id, EXCLUDED.credit_card_id) END,
      payment_category_id = COALESCE(card_statements.payment_category_id, EXCLUDED.payment_category_id),
      updated_at = NOW()
    RETURNING id
  `;
  return { id: row.id, replaced: Boolean(existing), month, year };
}

/** La conciliación del período activo; sin período, solo lista los meses con extractos. */
export async function loadReconciliation(
  period: PeriodRow | null
): Promise<ReconciliationResponse> {
  return loadMonthReconciliation(
    {
      month: period ? Number(period.month) : -1,
      year: period ? Number(period.year) : -1,
    },
    period
  );
}

/** El período de ese mes (0-11) y año, o null si no existe. */
export async function findPeriodByMonth(
  month: number,
  year: number
): Promise<PeriodRow | null> {
  const [period] = await sql`
    SELECT * FROM periods WHERE month = ${month} AND year = ${year} LIMIT 1
  `;
  return (period as PeriodRow) || null;
}

/**
 * Concilia los extractos que se pagan en ese mes. El período solo aporta el
 * presupuesto: sin él se concilia igual y `budgets` queda vacío.
 */
export async function loadMonthReconciliation(
  { month, year }: { month: number; year: number },
  period: PeriodRow | null
): Promise<ReconciliationResponse> {
  const cards = await loadCards();
  const months = await sql`
    SELECT payment_month, payment_year, COUNT(*)::int AS count
    FROM card_statements
    GROUP BY payment_month, payment_year ORDER BY payment_year DESC, payment_month DESC
  `;
  const otherMonths = months
    .map((m: any) => ({
      month: m.payment_month,
      year: m.payment_year,
      count: m.count,
    }))
    .filter((m: any) => m.month !== month || m.year !== year);

  const rows = await sql`
    SELECT id, credit_card_id, payment_category_id, payment_month, payment_year, data
    FROM card_statements
    WHERE payment_month = ${month} AND payment_year = ${year}
    ORDER BY bank, last_four_digits
  `;
  const statements: StoredStatement[] = rows.map((f: any) =>
    toStatement(f, cards)
  );
  const base: ReconciliationResponse = {
    period: period
      ? {
          id: period.id,
          name: period.name,
          month: Number(period.month),
          year: Number(period.year),
        }
      : null,
    statements,
    result: { lines: [], leftovers: [] },
    cards,
    budgets: {},
    suggestions: {},
    otherMonths,
    fixes: {},
  };
  if (!statements.length) return base;

  const dates = statements.flatMap((e) => [
    e.start,
    ...e.lines.map((l) => l.date),
  ]);
  const start = addDays(
    dates.reduce((a, b) => (a < b ? a : b)),
    -MARGIN_DAYS
  );
  const cutoff = statements.reduce((m, e) => (e.cutoff > m ? e.cutoff : m), '');
  const expenses = await loadExpenses(start, addDays(cutoff, 45));

  // Un gasto viejo suelto no cuenta: la historia empieza en el primer mes de
  // uso de verdad, con tres o más gastos a crédito.
  const [history] = await sql`
    SELECT to_char(COALESCE(
      (SELECT MIN(first_use) FROM (
        SELECT MIN(date) AS first_use FROM expenses
        WHERE payment_method = 'credit'
        GROUP BY date_trunc('month', date) HAVING COUNT(*) >= 3
      ) busy_months),
      (SELECT MIN(date) FROM expenses WHERE payment_method = 'credit')
    ), 'YYYY-MM-DD') AS start
  `;

  const ids = statements.map((e) => e.id);
  const decisions = await sql`
    SELECT d.statement_id, d.line_key, d.decision, x.bank, x.last_four_digits AS "lastFour"
    FROM card_statement_decisions d
    JOIN card_statements x ON x.id = d.statement_id
  `;
  const activeDecisions = decisions.flatMap((d: any) => {
    const row = (statementId: string) => ({
      statementId,
      key: d.line_key as string,
      decision: d.decision as StoredDecision,
    });
    if (ids.includes(d.statement_id)) return [row(d.statement_id)];
    // Una compra a cuotas dada por buena no se vuelve a preguntar cada mes.
    if (d.decision !== 'correct') return [];
    return statements
      .filter(
        (e) =>
          e.bank === d.bank &&
          e.lastFour === d.lastFour &&
          e.lines.some((l) => l.key === d.line_key && (l.installment ?? 1) > 1)
      )
      .map((e) => row(e.id));
  });

  // Sin la tabla (migración sin repetir) la conciliación sigue como antes.
  const fixRows = await sql`
    SELECT statement_id, line_key, fix_type FROM card_statement_fixes
    WHERE statement_id = ANY(${ids}::uuid[])
  `.catch((error: unknown) => {
    if (isMissingTable(error)) return [];
    throw error;
  });
  const fixes: Record<string, FixType> = {};
  for (const f of fixRows) {
    fixes[`${f.statement_id}#${f.line_key}`] = f.fix_type as FixType;
  }

  const result = reconcile({
    statements,
    expenses,
    historyStart: history?.start ?? null,
    decisions: activeDecisions,
    previous: await loadPreviousLines(statements),
  });

  return {
    ...base,
    result,
    fixes,
    budgets: period ? await loadBudgets(period.id, statements) : {},
    suggestions: suggest(result.lines, expenses, statements),
  };
}

const PREVIOUS_STATEMENTS = 3;

/** Las líneas de los extractos previos de cada tarjeta, para comparar cargos. */
async function loadPreviousLines(
  statements: StoredStatement[]
): Promise<Record<string, StatementLine[][]>> {
  const output: Record<string, StatementLine[][]> = {};
  for (const e of statements) {
    const rows = await sql`
      SELECT data FROM card_statements
      WHERE bank = ${e.bank} AND last_four_digits = ${e.lastFour}
        AND cutoff_date < ${e.cutoff}
      ORDER BY cutoff_date DESC LIMIT ${PREVIOUS_STATEMENTS}
    `;
    output[e.id] = rows.map((f: any) => (f.data as ParsedStatement).lines);
  }
  return output;
}

async function loadExpenses(
  start: string,
  until: string
): Promise<RegisteredExpense[]> {
  const rows = await sql`
    SELECT e.id, to_char(e.date, 'YYYY-MM-DD') AS date, e.description,
      e.store_name, e.amount, e.payment_method, e.credit_card_id,
      e.category_id, e.pending, c.name AS category, p.name AS period
    FROM expenses e
    JOIN categories c ON c.id = e.category_id
    JOIN periods p ON p.id = e.period_id
    WHERE e.date BETWEEN ${start} AND ${until}
  `;
  return rows.map((f: any) => ({
    id: f.id,
    date: f.date,
    description: f.description,
    store: f.store_name,
    amount: Number(f.amount),
    method: f.payment_method,
    creditCardId: f.credit_card_id,
    categoryId: f.category_id,
    category: f.category,
    period: f.period,
    isPending: Boolean(f.pending),
  }));
}

async function loadBudgets(
  periodId: string,
  statements: StoredStatement[]
): Promise<Record<string, CardBudget>> {
  const output: Record<string, CardBudget> = {};
  const categories = new Set(
    statements.map((e) => e.paymentCategoryId).filter((x): x is string => !!x)
  );
  for (const id of Array.from(categories)) {
    const [b] = await sql`
      SELECT COALESCE(SUM(expected_amount), 0) AS total FROM budgets
      WHERE period_id = ${periodId} AND category_id = ${id}
    `;
    const [g] = await sql`
      SELECT COALESCE(SUM(amount), 0) AS total FROM expenses
      WHERE period_id = ${periodId} AND category_id = ${id}
    `;
    output[id] = { expected: Number(b.total), paid: Number(g.total) };
  }
  return output;
}

/** Categoría que más se usó antes en un comercio parecido. */
function suggest(
  lines: ReconciliationResponse['result']['lines'],
  expenses: RegisteredExpense[],
  statements: StoredStatement[]
): Record<string, string> {
  const ofPayment = new Set(statements.map((e) => e.paymentCategoryId));
  const output: Record<string, string> = {};
  for (const l of lines) {
    if (
      l.expenses.length ||
      (l.line.type !== 'purchase' && l.line.type !== 'cash_advance')
    )
      continue;
    const votes = new Map<string, number>();
    for (const g of expenses) {
      if (ofPayment.has(g.categoryId)) continue;
      const s = similarity(
        l.line.description,
        `${g.description} ${g.store ?? ''}`
      );
      if (s >= 0.5) votes.set(g.categoryId, (votes.get(g.categoryId) ?? 0) + s);
    }
    const [best] = Array.from(votes).sort((a, b) => b[1] - a[1]);
    if (best) output[`${l.statementId}#${l.line.key}`] = best[0];
  }
  return output;
}
