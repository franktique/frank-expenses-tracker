# Migración: retiros de ahorro en el plan columnar

Cambia el CHECK de `columnar_plan_cells.amount` para aceptar montos negativos
(de -999999999999 a 999999999999, distintos de 0). No modifica datos.

## Orden

Se aplica después de `migrate-columnar-plans`. Se puede correr antes o después
de desplegar el código; hasta que se aplique, guardar un retiro falla.

```bash
curl -b /tmp/sesion -X POST http://localhost:3000/api/migrate-columnar-saving-withdrawals
```

Respuesta: `{ "success": true, "message": "..." }`. Es idempotente.

## Rollback

`scripts/rollback-columnar-saving-withdrawals.sql` **borra los retiros** y
restaura el CHECK que solo acepta montos positivos.
