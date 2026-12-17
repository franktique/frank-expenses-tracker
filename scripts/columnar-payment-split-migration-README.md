# Migración: Débito / Crédito en el plan columnar

Agrega `columnar_plan_cells.payment_type` (`'debit' | 'credit'`) y la incluye
en la clave primaria `(row_id, month_key, payment_type)`. Las celdas
existentes quedan como `debit` con el mismo monto.

## Orden

Se aplica después de `migrate-columnar-plans` (necesita `columnar_plan_cells`).

```bash
curl -b /tmp/sesion -X POST http://localhost:3000/api/migrate-columnar-payment-split
```

Respuesta: `{ "success": true, "message": "...", "cells": { "debit": N, "credit": M } }`.

## Idempotencia

Se puede ejecutar varias veces: la columna usa `IF NOT EXISTS`, el CHECK solo
se crea si falta y la clave primaria solo se reemplaza si no tiene ya las tres
columnas. El `DEFAULT 'debit'` se conserva.

## Rollback

`scripts/rollback-columnar-payment-split.sql` suma el crédito al débito del
mismo mes (tope 999999999999), convierte el crédito huérfano en débito, borra
el resto y restaura la clave `(row_id, month_key)`.

Consecuencia: el Neto y el Saldo acumulado cambian tras el rollback, porque el
crédito pasa a ser débito.
