-- Conciliación de extractos. Equivale a POST /api/migrate-conciliacion.
CREATE TABLE IF NOT EXISTS conciliacion_extractos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  banco VARCHAR(30) NOT NULL,
  ultimos4 CHAR(4) NOT NULL,
  corte DATE NOT NULL,
  mes_pago INTEGER NOT NULL CHECK (mes_pago BETWEEN 0 AND 11),
  anio_pago INTEGER NOT NULL,
  credit_card_id UUID REFERENCES credit_cards(id) ON DELETE SET NULL,
  categoria_pago_id UUID REFERENCES categories(id) ON DELETE SET NULL,
  datos JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (banco, ultimos4, corte)
);
CREATE INDEX IF NOT EXISTS idx_conciliacion_extractos_mes
  ON conciliacion_extractos (anio_pago, mes_pago);
CREATE TABLE IF NOT EXISTS conciliacion_decisiones (
  extracto_id UUID NOT NULL
    REFERENCES conciliacion_extractos(id) ON DELETE CASCADE,
  linea_key TEXT NOT NULL,
  decision VARCHAR(20) NOT NULL CHECK (decision IN ('correcto', 'reclamar', 'es_este', 'no_es_este')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (extracto_id, linea_key)
);
