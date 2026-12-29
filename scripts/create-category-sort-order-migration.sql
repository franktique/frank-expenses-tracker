-- Orden de las categorías en el Resumen de Presupuesto. Idempotente.
-- Las categorías existentes quedan en 50.

ALTER TABLE categories
  ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 50
    CHECK (sort_order BETWEEN 0 AND 999);
