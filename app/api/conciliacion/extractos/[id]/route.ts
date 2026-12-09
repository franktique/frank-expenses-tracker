import { type NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { sql } from '@/lib/db';

type Ctx = { params: Promise<{ id: string }> };

const Cambio = z
  .object({
    creditCardId: z.string().uuid().nullable().optional(),
    categoriaPagoId: z.string().uuid().nullable().optional(),
  })
  .strict();
const Id = z.string().uuid();

/** Asocia el extracto con una tarjeta o con su categoría de pago. */
export async function PATCH(request: NextRequest, { params }: Ctx) {
  const id = Id.safeParse((await params).id);
  const cuerpo = Cambio.safeParse(await request.json().catch(() => null));
  if (!id.success || !cuerpo.success) {
    return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 });
  }
  const { creditCardId, categoriaPagoId } = cuerpo.data;
  try {
    const [fila] = await sql`
      UPDATE conciliacion_extractos SET
        credit_card_id = CASE WHEN ${creditCardId !== undefined}::boolean
          THEN ${creditCardId ?? null}::uuid ELSE credit_card_id END,
        categoria_pago_id = CASE WHEN ${categoriaPagoId !== undefined}::boolean
          THEN ${categoriaPagoId ?? null}::uuid ELSE categoria_pago_id END,
        updated_at = NOW()
      WHERE id = ${id.data}
      RETURNING id
    `;
    if (!fila) {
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
    await sql`DELETE FROM conciliacion_extractos WHERE id = ${id.data}`;
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Error al quitar extracto:', error);
    return NextResponse.json({ error: 'No se pudo quitar' }, { status: 500 });
  }
}
