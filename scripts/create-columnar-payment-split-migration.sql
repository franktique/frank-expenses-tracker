-- Plan columnar: divide cada celda en Débito / Crédito.
-- Idempotente. Las celdas existentes quedan como 'debit'.
-- Requiere create-columnar-plans-migration.sql aplicado antes.

ALTER TABLE columnar_plan_cells
  ADD COLUMN IF NOT EXISTS payment_type VARCHAR(6) NOT NULL DEFAULT 'debit';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'columnar_plan_cells_payment_type_check'
      AND conrelid = 'columnar_plan_cells'::regclass
  ) THEN
    ALTER TABLE columnar_plan_cells
      ADD CONSTRAINT columnar_plan_cells_payment_type_check
      CHECK (payment_type IN ('debit','credit'));
  END IF;
END $$;

DO $$
DECLARE
  pk_columns TEXT[];
  pk_name TEXT;
BEGIN
  SELECT c.conname,
         array_agg(a.attname::text ORDER BY a.attname::text)
    INTO pk_name, pk_columns
  FROM pg_constraint c
  JOIN pg_attribute a
    ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
  WHERE c.conrelid = 'columnar_plan_cells'::regclass AND c.contype = 'p'
  GROUP BY c.conname;

  IF pk_columns IS DISTINCT FROM ARRAY['month_key','payment_type','row_id'] THEN
    IF pk_name IS NOT NULL THEN
      EXECUTE format('ALTER TABLE columnar_plan_cells DROP CONSTRAINT %I', pk_name);
    END IF;
    ALTER TABLE columnar_plan_cells
      ADD CONSTRAINT columnar_plan_cells_pkey
      PRIMARY KEY (row_id, month_key, payment_type);
  END IF;
END $$;

SELECT payment_type, COUNT(*) FROM columnar_plan_cells GROUP BY payment_type;
