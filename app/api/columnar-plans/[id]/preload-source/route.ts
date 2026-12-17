import { sql } from '@/lib/db';
import {
  fetchActualSpendingByPaymentType,
  fetchBudgetsByPaymentType,
  fetchIncomesByDescription,
  type PaymentTypeAmount,
} from '@/lib/columnar-plan/actual-amounts';
import {
  apiError,
  internalError,
  isUuid,
  parsePlanId,
  validationError,
} from '@/lib/columnar-plan/api-errors';
import {
  centsToDecimalString,
  parseDecimalToCents,
} from '@/lib/columnar-plan/money';
import {
  PAYMENT_TYPES,
  preloadSourceQuerySchema,
  type PaymentType,
} from '@/types/columnar-plan';
import { NextResponse } from 'next/server';

type Ctx = { params: Promise<{ id: string }> };
type DbRow = Record<string, any>;

interface CategoryAmounts {
  categoryId: string;
  categoryName: string;
  debit: string;
  credit: string;
}

/** Decimal de la BD → string sin ceros sobrantes; negativos se recortan a 0. */
function toAmount(raw: unknown): { amount: string; clamped: boolean } {
  const cents = parseDecimalToCents(String(raw ?? '0'), {
    allowNegative: true,
  });
  if (cents === null) return { amount: '0', clamped: false };
  if (cents < 0) return { amount: '0', clamped: true };
  return { amount: centsToDecimalString(cents), clamped: false };
}

/** Normaliza los dos montos de una categoría y anota los recortes. */
function toCategory(
  categoryId: string,
  categoryName: string,
  raw: Record<PaymentType, unknown>,
  warnings: string[]
): CategoryAmounts {
  const out = { debit: '0', credit: '0' };
  for (const paymentType of PAYMENT_TYPES) {
    const { amount, clamped } = toAmount(raw[paymentType]);
    out[paymentType] = amount;
    if (clamped) warnings.push(`NEGATIVE_CLAMPED:${categoryId}:${paymentType}`);
  }
  return { categoryId, categoryName, ...out };
}

/** Une los montos por tipo de pago con el nombre de cada categoría. */
async function categoriesFromPeriod(
  amounts: PaymentTypeAmount[],
  warnings: string[]
): Promise<CategoryAmounts[]> {
  const byCategory = new Map<string, Record<PaymentType, unknown>>();
  for (const a of amounts) {
    const entry = byCategory.get(a.categoryId) ?? { debit: '0', credit: '0' };
    entry[a.paymentType] = a.amount;
    byCategory.set(a.categoryId, entry);
  }
  const ids = Array.from(byCategory.keys());
  if (ids.length === 0) return [];
  const names = (await sql`
    SELECT id, name FROM categories WHERE id = ANY(${ids}::uuid[])
  `) as DbRow[];
  const nameById = new Map(names.map((r) => [String(r.id), String(r.name)]));
  return ids
    .map((id) =>
      toCategory(id, nameById.get(id) ?? '', byCategory.get(id)!, warnings)
    )
    .sort(
      (a, b) =>
        a.categoryName.localeCompare(b.categoryName) ||
        a.categoryId.localeCompare(b.categoryId)
    );
}

export async function GET(request: Request, { params }: Ctx) {
  try {
    const parsedId = parsePlanId((await params).id);
    if (!parsedId.ok) return parsedId.response;

    const url = new URL(request.url);
    const parsed = preloadSourceQuerySchema.safeParse({
      type: url.searchParams.get('type'),
      sourceId: url.searchParams.get('sourceId'),
    });
    if (!parsed.success) return validationError(parsed.error);
    const { type, sourceId } = parsed.data;

    const warnings: string[] = [];
    let name: string;
    let categories: CategoryAmounts[];
    let incomes: { name: string; amount: string }[];

    if (type === 'simulation') {
      if (!/^\d{1,9}$/.test(sourceId)) return apiError(404, 'SOURCE_NOT_FOUND');
      const simId = Number(sourceId);
      const found = (await sql`
        SELECT id, name FROM simulations WHERE id = ${simId}
      `) as DbRow[];
      if (found.length === 0) return apiError(404, 'SOURCE_NOT_FOUND');
      name = String(found[0].name);
      const rows = (await sql`
        SELECT sb.category_id, c.name,
          (COALESCE(sb.efectivo_amount, 0)
            - COALESCE(sb.ahorro_efectivo_amount, 0))::text AS debit,
          (COALESCE(sb.credito_amount, 0)
            - COALESCE(sb.ahorro_credito_amount, 0))::text AS credit
        FROM simulation_budgets sb
        JOIN categories c ON c.id = sb.category_id
        WHERE sb.simulation_id = ${simId}
        ORDER BY c.name
      `) as DbRow[];
      categories = rows.map((r) =>
        toCategory(
          String(r.category_id),
          String(r.name),
          { debit: r.debit, credit: r.credit },
          warnings
        )
      );
      const simIncomes = (await sql`
        SELECT description AS name, amount::text AS amount
        FROM simulation_incomes
        WHERE simulation_id = ${simId}
        ORDER BY id
      `) as DbRow[];
      incomes = simIncomes.map((r) => ({
        name: String(r.name),
        amount: toAmount(r.amount).amount,
      }));
    } else {
      if (!isUuid(sourceId)) return apiError(404, 'SOURCE_NOT_FOUND');
      const found = (await sql`
        SELECT id, name FROM periods WHERE id = ${sourceId}::uuid
      `) as DbRow[];
      if (found.length === 0) return apiError(404, 'SOURCE_NOT_FOUND');
      name = String(found[0].name);
      const amounts =
        type === 'period'
          ? await fetchBudgetsByPaymentType([sourceId])
          : await fetchActualSpendingByPaymentType([sourceId]);
      categories = await categoriesFromPeriod(amounts, warnings);
      incomes = (await fetchIncomesByDescription(sourceId)).map((i) => ({
        name: i.name,
        amount: toAmount(i.amount).amount,
      }));
    }

    return NextResponse.json({
      source: { type, id: sourceId, name },
      categories,
      incomes,
      warnings,
    });
  } catch (error) {
    return internalError(error);
  }
}
