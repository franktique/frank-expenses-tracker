# Migración: Plan columnar

## Propósito

Crea las 4 tablas de la simulación columnar multi-mes (`/simular-columnar`):
`columnar_plans`, `columnar_plan_subgroups`, `columnar_plan_rows` y
`columnar_plan_cells`. Diseño completo en
`specs/001-simulacion-columnar/data-model.md`.

## Cómo ejecutar

```bash
curl -X POST http://localhost:3000/api/migrate-columnar-plans
```

`GET` responde 405. Requiere que la tabla `categories` ya exista.

## Idempotencia

Todo el DDL usa `IF NOT EXISTS`; se puede ejecutar varias veces sin error ni
pérdida de datos.

## Rollback

Ejecuta `scripts/rollback-columnar-plans.sql` (elimina las 4 tablas y **todos**
los planes).

## Diagrama

```text
columnar_plans 1 ──< columnar_plan_subgroups
      │                     │ (0..1)
      │ 1                   ▼
      └──────────────< columnar_plan_rows >──(0..1)── categories (ON DELETE SET NULL)
                            │ 1
                            └──< columnar_plan_cells   (PK row_id + month_key; disperso)
```

Las celdas con monto 0 no se guardan (ausencia de fila = 0).
