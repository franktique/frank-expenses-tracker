import { sql } from '@/lib/db';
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
import { preloadSourceQuerySchema } from '@/types/columnar-plan';
import { NextResponse } from 'next/server';

type Ctx = { params: Promise<{ id: string }> };
type DbRow = Record<string, any>;

/** Decimal de la BD → string sin ceros sobrantes; negativos se recortan a 0. */
function toAmount(raw: unknown): { amount: string; clamped: boolean } {
  const cents = parseDecimalToCents(String(raw ?? '0'), {
    allowNegative: true,
  });
  if (cents === null) return { amount: '0', clamped: false };
  if (cents < 0) return { amount: '0', clamped: true };
  return { amount: centsToDecimalString(cents), clamped: false };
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

    let name: string;
    let categories: DbRow[];
    let incomes: DbRow[];

    if (type === 'simulation') {
      if (!/^\d{1,9}$/.test(sourceId)) return apiError(404, 'SOURCE_NOT_FOUND');
      const simId = Number(sourceId);
      const found = (await sql`
        SELECT id, name FROM simulations WHERE id = ${simId}
      `) as DbRow[];
      if (found.length === 0) return apiError(404, 'SOURCE_NOT_FOUND');
      name = String(found[0].name);
      categories = (await sql`
        SELECT sb.category_id, c.name,
          (COALESCE(sb.efectivo_amount, 0) + COALESCE(sb.credito_amount, 0)
            - COALESCE(sb.ahorro_efectivo_amount, 0)
            - COALESCE(sb.ahorro_credito_amount, 0))::text AS amount
        FROM simulation_budgets sb
        JOIN categories c ON c.id = sb.category_id
        WHERE sb.simulation_id = ${simId}
        ORDER BY c.name
      `) as DbRow[];
      incomes = (await sql`
        SELECT description AS name, amount::text AS amount
        FROM simulation_incomes
        WHERE simulation_id = ${simId}
        ORDER BY id
      `) as DbRow[];
    } else {
      if (!isUuid(sourceId)) return apiError(404, 'SOURCE_NOT_FOUND');
      const found = (await sql`
        SELECT id, name FROM periods WHERE id = ${sourceId}::uuid
      `) as DbRow[];
      if (found.length === 0) return apiError(404, 'SOURCE_NOT_FOUND');
      name = String(found[0].name);
      // Todos los métodos de pago suman (R12).
      categories = (await sql`
        SELECT b.category_id, c.name, SUM(b.expected_amount)::text AS amount
        FROM budgets b
        JOIN categories c ON c.id = b.category_id
        WHERE b.period_id = ${sourceId}::uuid
        GROUP BY b.category_id, c.name
        ORDER BY c.name
      `) as DbRow[];
      incomes = (await sql`
        SELECT description AS name, SUM(amount)::text AS amount
        FROM incomes
        WHERE period_id = ${sourceId}::uuid
        GROUP BY description
        ORDER BY description
      `) as DbRow[];
    }

    const warnings: string[] = [];
    return NextResponse.json({
      source: { type, id: sourceId, name },
      categories: categories.map((r) => {
        const { amount, clamped } = toAmount(r.amount);
        if (clamped) warnings.push(`NEGATIVE_CLAMPED:${r.category_id}`);
        return {
          categoryId: String(r.category_id),
          categoryName: String(r.name),
          amount,
        };
      }),
      incomes: incomes.map((r) => ({
        name: String(r.name),
        amount: toAmount(r.amount).amount,
      })),
      warnings,
    });
  } catch (error) {
    return internalError(error);
  }
}
