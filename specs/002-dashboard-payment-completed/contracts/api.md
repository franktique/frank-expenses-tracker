# API Contracts: Pago completado

**Feature**: `002-dashboard-payment-completed`

Todas las rutas usan `sql` de `lib/db.ts`. Mensajes de error en español.

---

## 1. `PUT /api/dashboard/payment-completions` (nuevo)

Fija el estado deseado de la marca para una categoría en el periodo activo.
Idempotente: repetir la misma petición da el mismo resultado.

**Archivo**: `app/api/dashboard/payment-completions/route.ts`

### Request

```json
{
  "category_id": "8f6c…-uuid",
  "period_id": "1a2b…-uuid",
  "completed": true
}
```

| Campo         | Tipo    | Requerido | Regla                                  |
|---------------|---------|-----------|----------------------------------------|
| `category_id` | string  | sí        | UUID                                   |
| `period_id`   | string  | sí        | UUID; debe ser el periodo `is_open`    |
| `completed`   | boolean | sí        | `true` = marcar, `false` = desmarcar   |

### Responses

| Status | Cuándo                                              | Body |
|--------|-----------------------------------------------------|------|
| 200    | Estado aplicado (incluye no-ops idempotentes)       | `{ "category_id": "…", "period_id": "…", "completed": true }` |
| 400    | JSON inválido o falla Zod                           | `{ "error": "Datos inválidos", "details": [...] }` |
| 404    | `category_id` no existe (FK `23503` al marcar)      | `{ "error": "La categoría no existe" }` |
| 409    | No hay periodo activo o `period_id` ≠ periodo activo | `{ "error": "Sólo se puede marcar el pago completado en el periodo activo" }` |
| 500    | Error inesperado (incluida tabla inexistente)       | `{ "error": "No se pudo guardar el pago completado" }` |

Notas:
- Desmarcar una categoría no marcada, o una categoría inexistente, devuelve 200
  (DELETE sin filas afectadas).
- Cada escritura es una sola sentencia; entre peticiones concurrentes gana la
  última procesada.

---

## 2. `GET /api/dashboard` (modificado)

Se agrega un campo a la respuesta; el resto no cambia.

```json
{
  "activePeriod": { "...": "..." },
  "totalIncome": 0,
  "totalExpenses": 0,
  "budgetSummary": [ "...sin cambios..." ],
  "unverified_expenses_count": 0,
  "completedCategoryIds": ["8f6c…-uuid"],
  "fundFilter": null
}
```

- `completedCategoryIds: string[]` — categorías con fila en
  `category_payment_completions` para el periodo activo. Puede incluir categorías
  que no aparecen en `budgetSummary` (sin presupuesto ni gastos); el cliente las
  ignora porque no hay fila.
- Sin periodo activo → `[]`.
- Tabla inexistente (Postgres `42P01`) → `[]` y `console.warn`, no 500.

---

## 3. `GET|POST|DELETE /api/migrate-payment-completions` (nuevo)

**Archivo**: `app/api/migrate-payment-completions/route.ts`
(+ `scripts/create-payment-completions-migration.sql`,
`scripts/rollback-payment-completions.sql`)

| Método       | Efecto                                                           | 200 Body |
|--------------|------------------------------------------------------------------|----------|
| `GET`/`POST` | `CREATE TABLE IF NOT EXISTS` + índice; idempotente               | `{ "success": true, "message": "…", "created": <bool> }` |
| `DELETE`     | `DROP TABLE IF EXISTS category_payment_completions` (rollback)   | `{ "success": true, "dropped": true }` |
| (error)      | 500                                                              | `{ "success": false, "message": "Migration failed: …" }` |

---

## 4. Contrato de UI (Dashboard, `components/dashboard-view.tsx`)

| Elemento | Comportamiento |
|----------|----------------|
| Checkbox por fila | A la izquierda del nombre, en todas las filas de la tabla. `aria-label`/`title`: "Marcar pago completado" o "Desmarcar pago completado". |
| Clic | Cambio optimista inmediato de checkbox, color y KPI; `PUT` con estado deseado y el `period_id` del Dashboard. |
| Error | Revertir al último estado confirmado + `toast` destructivo: "No se pudo guardar el pago completado" con el `error` del servidor como descripción; si la red falla o el cuerpo no trae `error`: "Revisa tu conexión e inténtalo de nuevo". |
| Color | Marcada → `bg-green-100 dark:bg-green-950/50` siempre. Desmarcada → cascada actual. |
| Pendientes | Marcada con `pending_amount > 0` → ícono `Clock` con tooltip "Tiene gastos pendientes por {monto}". |
| Filtro "Solo sin pagos" | Muestra sólo filas con `total_amount === 0` y no marcadas. |
| KPI "Disponible Efectivo" | Valor y "Obligaciones: X" calculados con las marcas; `title` de la tarjeta explica el ajuste. |
