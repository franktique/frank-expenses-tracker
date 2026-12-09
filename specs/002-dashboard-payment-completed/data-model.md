# Data Model: Pago completado por categoría y periodo

**Feature**: `002-dashboard-payment-completed` | **Date**: 2026-12-09

## Entidad nueva: `category_payment_completions`

Marca de "pago completado". La existencia de la fila significa que la categoría
está marcada en ese periodo; no existe estado "desmarcada" almacenado.

| Columna       | Tipo          | Restricciones                                             |
|---------------|---------------|-----------------------------------------------------------|
| `category_id` | `UUID`        | `NOT NULL`, `REFERENCES categories(id) ON DELETE CASCADE` |
| `period_id`   | `UUID`        | `NOT NULL`, `REFERENCES periods(id) ON DELETE CASCADE`    |
| `created_at`  | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()`                                  |
| `updated_at`  | `TIMESTAMPTZ` | `NOT NULL DEFAULT NOW()`                                  |

- **Clave primaria**: `(category_id, period_id)` → máximo una marca por
  categoría y periodo (FR-003).
- **Índice**: `idx_category_payment_completions_period ON (period_id)` para la
  lectura del Dashboard por periodo.
- **Cascada**: borrar la categoría o el periodo borra sus marcas (FR-003).

### Reglas de validación (servidor)

- `category_id`, `period_id`: UUID válidos (Zod `z.string().uuid()`).
- `completed`: booleano obligatorio (estado deseado, nunca toggle — FR-011a).
- `period_id` MUST ser el periodo con `is_open = true`; si no → 409 (FR-009a).
- `category_id` inexistente → violación FK `23503` → 404.

### Transiciones de estado

```text
           PUT completed=true  (INSERT … ON CONFLICT DO UPDATE updated_at)
 [sin fila] ─────────────────────────────────────────────▶ [fila existe]
     ▲  │                                                      │  ▲
     │  └── PUT completed=false (DELETE, no-op) ─┐   ┌── PUT completed=true (actualiza updated_at)
     │                                           ▼   ▼
     └──────────── PUT completed=false (DELETE) ◀─────
```

Ambas transiciones son idempotentes. Sólo se aplican sobre el periodo activo.

## Tipos TypeScript (cambios)

### `types/dashboard.ts`

- `DashboardData` añade `completedCategoryIds: string[]` — ids de categorías
  marcadas en el periodo activo (vacío si la tabla aún no existe).
- `calculateCashObligationBalance(totalIncome, budgetSummary, completedCategoryIds?: ReadonlySet<string>)`:

  ```text
  obligation(item) =
    completedCategoryIds?.has(item.category_id) ? cash_amount + debit_amount
    : cash_debit_budget > 0                     ? cash_debit_budget
    :                                             cash_amount + debit_amount
  obligations = Σ obligation(item)        (sobre budgetSummary completo, sin filtros)
  balance     = totalIncome − obligations
  ```

  Sin el tercer argumento (o con set vacío) el resultado es idéntico al actual
  (SC-004). `BudgetSummaryItem` NO cambia.

### `types/payment-completions.ts` (nuevo)

- `PaymentCompletionRequestSchema` (Zod): `{ category_id: uuid, period_id: uuid, completed: boolean }`.
- `PaymentCompletionResponse`: `{ category_id: string; period_id: string; completed: boolean }`.

### Estado de cliente (`lib/payment-completion-state.ts`, no persistido)

| Campo        | Tipo                    | Significado                                        |
|--------------|-------------------------|----------------------------------------------------|
| `displayed`  | `Set<string>`           | Marcas mostradas (optimistas); alimentan KPI/color/filtro |
| `confirmed`  | `Map<string, boolean>`  | Último estado confirmado por el servidor por categoría |
| `latestSeq`  | `Map<string, number>`   | Secuencia de la última petición **en curso** por categoría (sin entrada = nada pendiente) |

Eventos: `request(categoryId, completed, seq)` → actualiza `displayed` y
`latestSeq`; `success(categoryId, completed, seq)` → si `seq` es el último,
actualiza `confirmed` y borra la entrada de `latestSeq`; si no, ignora;
`failure(categoryId, seq)` → si `seq` es el último, `displayed` vuelve a
`confirmed` y borra la entrada de `latestSeq`; si no, ignora;
`reset(ids)` (refetch en el mismo periodo) → `confirmed` se toma del servidor
para **todas** las categorías (incluidas las que tienen petición en curso, para
que un fallo posterior revierta al estado real); `displayed` también, salvo las
categorías con entrada en `latestSeq`, que conservan su `displayed` y su
`latestSeq`; `resetPeriod(ids)` (cambio de periodo)
→ reinicio total de los tres campos.

Las secuencias las genera el hook con un contador monotónico que nunca se
reinicia, así que una respuesta tardía nunca coincide con una petición nueva.

## Entidades existentes relacionadas

- **Category** (`categories.id UUID`): recibe la marca; aporta `cash_debit_budget`
  y `cash_amount + debit_amount` (de `BudgetSummaryItem`, ya calculado por
  `GET /api/dashboard`, incluye pendientes).
- **Period** (`periods.id UUID`, `is_open`): ámbito de la marca; sólo el abierto es editable.
