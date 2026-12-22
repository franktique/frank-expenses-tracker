-- Rollback de los saldos iniciales de ahorro del plan columnar.
-- Atención: borra los saldos; el Ahorro acumulado vuelve a empezar en 0.
-- Desplegar antes el código anterior: el actual lee esta columna.

ALTER TABLE columnar_plan_rows DROP COLUMN IF EXISTS initial_balance;
