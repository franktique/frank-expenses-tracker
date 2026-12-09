-- Marca "pago completado" por categoría y periodo (feature 002).
-- La existencia de la fila significa que la categoría está marcada.
CREATE TABLE IF NOT EXISTS category_payment_completions (
  category_id UUID NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  period_id UUID NOT NULL REFERENCES periods(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (category_id, period_id)
);

CREATE INDEX IF NOT EXISTS idx_category_payment_completions_period
  ON category_payment_completions (period_id);
