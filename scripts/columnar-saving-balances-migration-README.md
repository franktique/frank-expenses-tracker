# Migración: saldos iniciales de ahorro en el plan columnar

Agrega `columnar_plan_rows.initial_balance` (0 en las filas existentes).

## Orden

Se aplica después de `migrate-columnar-plans` y **antes de usar el código
nuevo**: sin la columna, abrir un plan falla. El código anterior la ignora.

```bash
curl -b /tmp/sesion -X POST http://localhost:3000/api/migrate-columnar-saving-balances
```

Respuesta: `{ "success": true, "message": "..." }`. Es idempotente.

## Rollback

`scripts/rollback-columnar-saving-balances.sql` **borra los saldos**. Se corre
después de volver al código anterior.
