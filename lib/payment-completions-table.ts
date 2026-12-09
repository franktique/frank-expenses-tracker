import { sql } from '@/lib/db';

/** Idempotent: creates `category_payment_completions` when missing. */
export async function ensurePaymentCompletionsTable(): Promise<void> {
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
}
