-- Borra el orden configurado de todas las categorías.

ALTER TABLE categories DROP COLUMN IF EXISTS sort_order;
