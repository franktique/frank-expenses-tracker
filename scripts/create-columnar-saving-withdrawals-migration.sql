-- Plan columnar: permite montos negativos (retiros en filas de ahorro).
-- Idempotente. No modifica datos. Que solo las filas de ahorro los usen lo
-- garantiza PUT /api/columnar-plans/[id]/cells: el CHECK no ve la sección.
-- Requiere create-columnar-plans-migration.sql aplicado antes.

ALTER TABLE columnar_plan_cells
  DROP CONSTRAINT IF EXISTS columnar_plan_cells_amount_check,
  ADD CONSTRAINT columnar_plan_cells_amount_check
    CHECK (amount <> 0 AND amount BETWEEN -999999999999 AND 999999999999);
