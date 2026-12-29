# Migración: orden de categorías

Agrega `categories.sort_order` (entero de 0 a 999, 50 por defecto).

```bash
curl -b /tmp/sesion -X POST http://localhost:3000/api/migrate-category-sort-order
```

Es idempotente. Hasta que se aplique, el dashboard ordena alfabéticamente y
guardar un orden falla.

Rollback: `scripts/rollback-category-sort-order-migration.sql` (borra el orden
configurado).
