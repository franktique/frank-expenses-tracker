-- Business income projections (/simular-ingresos): saved what-if scenarios.
-- Only inputs are stored; every amount is derived at read time.
-- Idempotent: safe to run more than once.
CREATE TABLE IF NOT EXISTS business_projection_scenarios (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL
    CHECK (char_length(btrim(name)) BETWEEN 1 AND 400),
  target_amount BIGINT NOT NULL
    CHECK (target_amount BETWEEN 1 AND 1000000000000),
  weeks_per_month NUMERIC(3,2) NOT NULL DEFAULT 4
    CHECK (weeks_per_month BETWEEN 1 AND 5),
  days_per_week NUMERIC(3,2) NOT NULL DEFAULT 5
    CHECK (days_per_week BETWEEN 1 AND 7),
  hours_per_day NUMERIC(4,2) NOT NULL DEFAULT 8
    CHECK (hours_per_day BETWEEN 1 AND 24),
  split_mode TEXT NOT NULL DEFAULT 'equal'
    CHECK (split_mode IN ('equal','percentage')),
  streams JSONB NOT NULL
    CHECK (jsonb_typeof(streams) = 'array' AND jsonb_array_length(streams) BETWEEN 1 AND 20),
  revision INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_business_projection_scenarios_updated_at
  ON business_projection_scenarios (updated_at DESC);
