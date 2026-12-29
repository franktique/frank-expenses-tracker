-- Categories marked 'DL' become unclassified before the value is disallowed.
BEGIN;

UPDATE categories SET tipo_gasto = NULL WHERE tipo_gasto = 'DL';

ALTER TABLE categories
DROP CONSTRAINT IF EXISTS check_valid_tipo_gasto,
ADD CONSTRAINT check_valid_tipo_gasto
CHECK (tipo_gasto IN ('F', 'V', 'SF', 'E'));

COMMIT;
