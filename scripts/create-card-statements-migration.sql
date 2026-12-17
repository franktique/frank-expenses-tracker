-- Conciliación de extractos. Equivale a POST /api/migrate-card-statements.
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
);
CREATE INDEX IF NOT EXISTS idx_card_statements_payment
  ON card_statements (payment_year, payment_month);
CREATE TABLE IF NOT EXISTS card_statement_decisions (
  statement_id UUID NOT NULL
    REFERENCES card_statements(id) ON DELETE CASCADE,
  line_key TEXT NOT NULL,
  decision VARCHAR(20) NOT NULL CHECK (decision IN ('correct', 'disputed', 'is_match', 'not_match')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (statement_id, line_key)
);
-- line_key: clave de la línea del extracto, o expense|<id> para un gasto sin cobro.
CREATE TABLE IF NOT EXISTS card_statement_fixes (
  statement_id UUID NOT NULL
    REFERENCES card_statements(id) ON DELETE CASCADE,
  line_key TEXT NOT NULL,
  fix_type VARCHAR(30) NOT NULL CHECK (fix_type IN ('move_card', 'to_credit', 'amount', 'register', 'delete_duplicate')),
  expense_id UUID NULL,
  before JSONB NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (statement_id, line_key)
);
