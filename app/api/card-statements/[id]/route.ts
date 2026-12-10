import { type NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { sql } from '@/lib/db';

type Ctx = { params: Promise<{ id: string }> };

const Change = z
  .object({
    creditCardId: z.string().uuid().nullable().optional(),
    paymentCategoryId: z.string().uuid().nullable().optional(),
  })
  .strict();
const Id = z.string().uuid();

/** Asocia el extracto con una tarjeta o con su categoría de pago. */
export async function PATCH(request: NextRequest, { params }: Ctx) {
  const id = Id.safeParse((await params).id);
  const body = Change.safeParse(await request.json().catch(() => null));
  if (!id.success || !body.success) {
    return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 });
  }
  const { creditCardId, paymentCategoryId } = body.data;
  try {
    const [row] = await sql`
      UPDATE card_statements SET
        credit_card_id = CASE WHEN ${creditCardId !== undefined}::boolean
          THEN ${creditCardId ?? null}::uuid ELSE credit_card_id END,
        payment_category_id = CASE WHEN ${paymentCategoryId !== undefined}::boolean
          THEN ${paymentCategoryId ?? null}::uuid ELSE payment_category_id END,
        updated_at = NOW()
      WHERE id = ${id.data}
      RETURNING id
    `;
    if (!row) {
      return NextResponse.json(
        { error: 'Extracto no encontrado' },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Error al actualizar extracto:', error);
    return NextResponse.json({ error: 'No se pudo guardar' }, { status: 500 });
  }
}

/** Quita el extracto y sus decisiones. No toca gastos. */
export async function DELETE(_request: NextRequest, { params }: Ctx) {
  const id = Id.safeParse((await params).id);
  if (!id.success) {
    return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 });
  }
  try {
    await sql`DELETE FROM card_statements WHERE id = ${id.data}`;
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Error al quitar extracto:', error);
    return NextResponse.json({ error: 'No se pudo quitar' }, { status: 500 });
  }
}
