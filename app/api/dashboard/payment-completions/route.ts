import { NextRequest, NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { ensurePaymentCompletionsTable } from '@/lib/payment-completions-table';
import { resolvePeriodById } from '@/lib/period-resolver';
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
    // The active period is local to each client, so is_open must not be required.
    const period = await resolvePeriodById(period_id);
    if (!period) {
      return NextResponse.json(
        { error: 'El periodo no existe' },
        { status: 404 }
      );
    }

    const save = async () => {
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
    };

    try {
      await save();
    } catch (error) {
      if ((error as { code?: string } | null)?.code !== '42P01') throw error;
      // First use on a database that has not been migrated yet.
      await ensurePaymentCompletionsTable();
      await save();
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
