-- Rollback de los retiros de ahorro del plan columnar.
-- Atención: borra los retiros (montos negativos); el Neto, el Saldo acumulado
-- y el Ahorro acumulado cambian en los planes que los usan.

DELETE FROM columnar_plan_cells WHERE amount < 0;

ALTER TABLE columnar_plan_cells
  DROP CONSTRAINT IF EXISTS columnar_plan_cells_amount_check,
  ADD CONSTRAINT columnar_plan_cells_amount_check
    CHECK (amount > 0 AND amount <= 999999999999);
