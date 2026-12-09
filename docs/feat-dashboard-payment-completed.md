# feat: marca "pago completado" en el Dashboard

Spec completa: `specs/002-dashboard-payment-completed/` (spec, plan, data-model, contracts, quickstart).

## Resumen

Cada categoría de la tabla de resumen del Dashboard tiene un checkbox a la izquierda.
Al marcarlo, el usuario indica que el pago de esa categoría en el **periodo activo** ya
está completo aunque lo pagado sea menor al presupuesto:

- La fila se pinta de verde (igual que un pago completo) y muestra un ícono/tooltip de "pago completado".
- El KPI **Disponible Efectivo** usa lo realmente pagado (`cash_amount + debit_amount`) en lugar del presupuesto `cash_debit_budget` para esa categoría.
- El filtro "sólo sin pagos" no oculta/muestra por error las categorías marcadas.
- La marca se guarda por categoría y periodo, con guardado optimista y rollback ante error.

Fórmula del KPI:

```
obligation(item) = marcada            ? cash_amount + debit_amount
                 : cash_debit_budget>0 ? cash_debit_budget
                 :                      cash_amount + debit_amount
balance = totalIncome − Σ obligation(item)
```

Sin marcas el resultado es idéntico al anterior. Los demás KPIs, totales y
`ExportBudgetSummaryButton` no cambian.

## Tabla `category_payment_completions`

| Columna       | Tipo          | Notas                                   |
| ------------- | ------------- | --------------------------------------- |
| `category_id` | `UUID`        | FK `categories(id)` `ON DELETE CASCADE` |
| `period_id`   | `UUID`        | FK `periods(id)` `ON DELETE CASCADE`    |
| `created_at`  | `TIMESTAMPTZ` | `DEFAULT NOW()`                         |
| `updated_at`  | `TIMESTAMPTZ` | `DEFAULT NOW()`                         |

PK `(category_id, period_id)`; índice por `period_id`. La existencia de la fila = marcada.

## Endpoints

| Método              | Ruta                                 | Descripción                                                                                                                |
| ------------------- | ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `PUT`               | `/api/dashboard/payment-completions` | Body `{category_id, period_id, completed}`. Idempotente. 200 / 400 / 404 (categoría) / 409 (no es el periodo activo) / 500 |
| `GET`               | `/api/dashboard`                     | Agrega `completedCategoryIds: string[]` (vacío si no hay periodo activo o la tabla no existe)                              |
| `GET\|POST\|DELETE` | `/api/migrate-payment-completions`   | Crea (idempotente) o revierte la tabla                                                                                     |

Contratos detallados: `specs/002-dashboard-payment-completed/contracts/api.md`.

## Migración (obligatoria antes de usar)

```bash
curl -X POST http://localhost:3000/api/migrate-payment-completions
```

Antes de migrar, `GET /api/dashboard` sigue funcionando (devuelve `completedCategoryIds: []`),
pero el `PUT` responde **500** hasta que la tabla exista. Rollback: `scripts/rollback-payment-completions.sql`
(o `DELETE` al endpoint de migración).

## Archivos principales

- `types/dashboard.ts` — `calculateCashObligationBalance(..., completedCategoryIds?)`
- `types/payment-completions.ts`, `lib/payment-completion-state.ts`, `hooks/use-payment-completions.ts`
- `lib/dashboard-row-status.ts` — color/estado de fila
- `components/dashboard-view.tsx` — checkbox, color, ícono, filtro, KPI

## Validación

Ver [quickstart.md](../specs/002-dashboard-payment-completed/quickstart.md) (§1 checks estáticos, §2 migración, §3 API, §4 escenarios en navegador con contraseña `123`, §5 rollback).
