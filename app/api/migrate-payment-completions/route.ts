import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { ensurePaymentCompletionsTable } from '@/lib/payment-completions-table';

/**
 * Migrates the schema for the dashboard "payment completed" mark.
 *
 * Creates `category_payment_completions` (one row per category and period).
 * Idempotent — safe to call multiple times. DELETE drops the table.
 *
 * GET | POST | DELETE /api/migrate-payment-completions
 */

async function runMigration() {
  const existing = await sql`
    SELECT 1
    FROM information_schema.tables
    WHERE table_name = 'category_payment_completions'
  `;

  await ensurePaymentCompletionsTable();

  return NextResponse.json({
    success: true,
    message: 'Payment completions table ready',
    created: existing.length === 0,
  });
}

export async function GET() {
  try {
    return await runMigration();
  } catch (error) {
    console.error('Payment completions migration failed:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Migration failed: ' + (error as Error).message,
      },
      { status: 500 }
    );
  }
}

export async function POST() {
  return GET();
}

export async function DELETE() {
  try {
    await sql`DROP TABLE IF EXISTS category_payment_completions`;
    return NextResponse.json({ success: true, dropped: true });
  } catch (error) {
    console.error('Payment completions rollback failed:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Rollback failed: ' + (error as Error).message,
      },
      { status: 500 }
    );
  }
}
