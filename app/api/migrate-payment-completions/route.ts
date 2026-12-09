import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';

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

  await sql`
    CREATE TABLE IF NOT EXISTS category_payment_completions (
      category_id UUID NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
      period_id UUID NOT NULL REFERENCES periods(id) ON DELETE CASCADE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (category_id, period_id)
    )
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_category_payment_completions_period
    ON category_payment_completions (period_id)
  `;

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
