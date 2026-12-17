-- Rollback de la división Débito / Crédito del plan columnar.
-- Atención: tras el rollback el Neto y el Saldo acumulado cambian, porque
-- el crédito pasa a ser débito (se suma a la celda de débito del mismo mes).

UPDATE columnar_plan_cells d
SET amount = LEAST(d.amount + c.amount, 999999999999)
FROM columnar_plan_cells c
WHERE d.payment_type = 'debit'
  AND c.payment_type = 'credit'
  AND c.row_id = d.row_id
  AND c.month_key = d.month_key;

-- Celdas de crédito sin débito en el mismo mes: pasan a débito.
UPDATE columnar_plan_cells c
SET payment_type = 'debit'
WHERE c.payment_type = 'credit'
  AND NOT EXISTS (
    SELECT 1 FROM columnar_plan_cells d
    WHERE d.row_id = c.row_id
      AND d.month_key = c.month_key
      AND d.payment_type = 'debit'
  );

DELETE FROM columnar_plan_cells WHERE payment_type = 'credit';

ALTER TABLE columnar_plan_cells DROP CONSTRAINT IF EXISTS columnar_plan_cells_pkey;
ALTER TABLE columnar_plan_cells
  DROP CONSTRAINT IF EXISTS columnar_plan_cells_payment_type_check;
ALTER TABLE columnar_plan_cells DROP COLUMN IF EXISTS payment_type;
ALTER TABLE columnar_plan_cells ADD PRIMARY KEY (row_id, month_key);
