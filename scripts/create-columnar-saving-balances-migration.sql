-- Plan columnar: saldo inicial por fila de ahorro (lo ahorrado antes del plan).
-- Idempotente. Las filas existentes quedan en 0. Que solo las filas de ahorro
-- lo usen lo garantiza PATCH /api/columnar-plans/[id]/rows/[rowId].
-- Requiere create-columnar-plans-migration.sql aplicado antes.

ALTER TABLE columnar_plan_rows
  ADD COLUMN IF NOT EXISTS initial_balance NUMERIC(15,2) NOT NULL DEFAULT 0
    CHECK (initial_balance BETWEEN -999999999999 AND 999999999999);
