import { sql } from '@/lib/db';

/** Crea las tablas de la conciliación. Se puede correr varias veces. */
export async function createCardStatementTables(): Promise<void> {
  await sql`
    CREATE TABLE IF NOT EXISTS card_statements (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      bank VARCHAR(30) NOT NULL,
      last_four_digits CHAR(4) NOT NULL,
      cutoff_date DATE NOT NULL,
      payment_month INTEGER NOT NULL CHECK (payment_month BETWEEN 0 AND 11),
      payment_year INTEGER NOT NULL,
      credit_card_id UUID REFERENCES credit_cards(id) ON DELETE SET NULL,
      payment_category_id UUID REFERENCES categories(id) ON DELETE SET NULL,
      data JSONB NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (bank, last_four_digits, cutoff_date)
    )
  `;
  await sql`
    CREATE INDEX IF NOT EXISTS idx_card_statements_payment
    ON card_statements (payment_year, payment_month)
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS card_statement_decisions (
      statement_id UUID NOT NULL
        REFERENCES card_statements(id) ON DELETE CASCADE,
      line_key TEXT NOT NULL,
      decision VARCHAR(20) NOT NULL CHECK (decision IN ('correct', 'disputed', 'is_match', 'not_match')),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (statement_id, line_key)
    )
  `;
  await sql`
    CREATE TABLE IF NOT EXISTS card_statement_fixes (
      statement_id UUID NOT NULL
        REFERENCES card_statements(id) ON DELETE CASCADE,
      line_key TEXT NOT NULL,
      fix_type VARCHAR(30) NOT NULL CHECK (fix_type IN ('move_card', 'to_credit', 'amount', 'register', 'delete_duplicate')),
      expense_id UUID NULL,
      before JSONB NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (statement_id, line_key)
    )
  `;
}

export async function dropCardStatementTables(): Promise<void> {
  await sql`DROP TABLE IF EXISTS card_statement_fixes`;
  await sql`DROP TABLE IF EXISTS card_statement_decisions`;
  await sql`DROP TABLE IF EXISTS card_statements`;
}

/** Postgres 42P01: la tabla no existe todavía. */
export function isMissingTable(error: unknown): boolean {
  const e = error as { code?: string; message?: string };
  return (
    e?.code === '42P01' ||
    /relation "card_statement\w*" does not exist/.test(e?.message ?? '')
  );
}
