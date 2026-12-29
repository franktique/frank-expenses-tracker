-- Allows 'DL' (Desc ley) in categories.tipo_gasto.
ALTER TABLE categories
DROP CONSTRAINT IF EXISTS check_valid_tipo_gasto,
ADD CONSTRAINT check_valid_tipo_gasto
CHECK (tipo_gasto IN ('F', 'V', 'SF', 'E', 'DL'));
