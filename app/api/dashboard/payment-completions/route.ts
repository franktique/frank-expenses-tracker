import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import {
  PaymentCompletionRequestSchema,
  PaymentCompletionResponse,
} from '@/types/payment-completions';

export async function PUT(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'JSON inválido' }, { status: 400 });
  }

  const parsed = PaymentCompletionRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Datos inválidos', details: parsed.error.flatten() },
      { status: 400 }
    );
  }
  const { category_id, period_id, completed } = parsed.data;

  try {
    const [activePeriod] = await sql`
      SELECT id FROM periods WHERE is_open = true
    `;

    if (!activePeriod || activePeriod.id !== period_id) {
      return NextResponse.json(
        {
          error: 'Sólo se puede marcar el pago completado en el periodo activo',
        },
        { status: 409 }
      );
    }

    if (completed) {
      await sql`
        INSERT INTO category_payment_completions (category_id, period_id)
        VALUES (${category_id}, ${period_id})
        ON CONFLICT (category_id, period_id)
        DO UPDATE SET updated_at = NOW()
      `;
    } else {
      await sql`
        DELETE FROM category_payment_completions
        WHERE category_id = ${category_id} AND period_id = ${period_id}
      `;
    }

    const response: PaymentCompletionResponse = {
      category_id,
      period_id,
      completed,
    };
    return NextResponse.json(response);
  } catch (error) {
    if (completed && (error as { code?: string } | null)?.code === '23503') {
      return NextResponse.json(
        { error: 'La categoría no existe' },
        { status: 404 }
      );
    }
    console.error('Error saving payment completion:', error);
    return NextResponse.json(
      { error: 'No se pudo guardar el pago completado' },
      { status: 500 }
    );
  }
}
