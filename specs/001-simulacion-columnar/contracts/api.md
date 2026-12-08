# API Contract: `/api/columnar-plans`

Todas las rutas son App Router (`app/api/columnar-plans/**/route.ts`), JSON y en español en los mensajes de error. Usan `sql` de `@/lib/db`. Los filtros opcionales siguen el patrón sentinel (`${x}::text IS NULL OR …`). Los montos van como **strings decimales** (`"1250000.50"`); `monthKey = year*12 + month0` (ver data-model.md).

## Convenciones comunes

- **Escrituras de datos** (todo lo marcado con ✎) aceptan `baseRevision: number` en el body y responden `{ revision: number, conflict: boolean, … }`. El cambio se aplica siempre; `conflict` es `true` si `baseRevision` ≠ la revisión previa (research R5).
- **Errores**: `{ error: string, code: string, field?: string }`.
  - `400 VALIDATION` (Zod; `field` = ruta del primer error)
  - `404 PLAN_NOT_FOUND` / `ROW_NOT_FOUND` / `SUBGROUP_NOT_FOUND` / `SOURCE_NOT_FOUND`
  - `409 NAME_TAKEN` (con `field: 'name'`)
  - `409 CATEGORY_ALREADY_IN_PLAN` (agregar una categoría que ya tiene fila)
  - `409 MONTH_LIMIT` (supera 120)
  - `409 LAST_MONTH` (eliminar el único mes)
  - `500 INTERNAL`
- Los IDs de ruta se validan como UUID. Un formato inválido responde `404 PLAN_NOT_FOUND` (para que la UI muestre "Plan no encontrado").

---

## Planes

### `GET /api/columnar-plans`
→ `200 { plans: [{ id, name, startMonthKey, monthCount, updatedAt }] }`, ordenados por `updatedAt DESC`.

### `POST /api/columnar-plans`
```json
{
  "name": "Proyección 2027",
  "startMonthKey": 24324,
  "monthCount": 12,                         // 1 | 12 | 24 | 36 (default 12)
  "initialBalance": "0",                    // opcional; puede ser negativo: ^-?\d{1,12}(\.\d{1,2})?$
  "copyStructureFromSimulationId": 7,       // opcional (int)
  "localStructure": {                       // opcional, solo con copyStructure…
    "categoryOrder": ["uuid", "..."],
    "excludedCategoryIds": ["uuid"]
  }
}
```
Crea el plan, las filas de Gastos (todas las categorías menos las excluidas; orden alfabético o `categoryOrder`), "Ingreso principal", "Ahorro" y, si aplica, los subgrupos copiados con sus asignaciones. Todo en una sola sentencia (R2).
→ `201 { plan, warnings: ('LOCAL_STRUCTURE_MISSING')[] }` · `409 NAME_TAKEN` · `404 SOURCE_NOT_FOUND`.

### `GET /api/columnar-plans/[id]`
Primero sincroniza los nombres de las filas de gasto con `categories` (R15); esa sincronización no incrementa `revision` ni cambia `updated_at`.
→ `200 { plan, subgroups, rows, cells }` (`ColumnarPlanDetail`) · `404 PLAN_NOT_FOUND`.

### `PATCH /api/columnar-plans/[id]` ✎ (salvo `viewState` solo)
```json
{ "baseRevision": 12, "name": "…", "initialBalance": "2000000" }
{ "viewState": { "collapsedSections": ["expense"], "collapsedYears": [2027] } }
```
Si el body trae solo `viewState`, no incrementa `revision` ni requiere `baseRevision`.
→ `200 { plan, revision, conflict }` · `409 NAME_TAKEN`.

### `DELETE /api/columnar-plans/[id]`
→ `200 { success: true }` (cascada a subgrupos, filas y celdas) · `404`.

### `POST /api/columnar-plans/[id]/duplicate`
`{ "name"?: string }`. Si se omite, el servidor usa `proposeCopyName()`: `"<n> (copia)"`, `"(copia 2)"`… recortado a 80. Copia el plan completo (meses, saldo inicial, `view_state`, subgrupos, filas, celdas) con IDs nuevos. Lo usan "Duplicar" y "Crear escenario".
→ `201 { plan }` · `409 NAME_TAKEN`.

---

## Meses

### `POST /api/columnar-plans/[id]/months` ✎
```json
{ "baseRevision": 3, "op": "append" | "prepend" | "appendYear" }
{ "baseRevision": 3, "op": "duplicateToNext", "sourceMonthKey": 24335 }
```
`duplicateToNext` agrega un mes al final y copia en él las celdas de `sourceMonthKey` (todas las filas, incluidas las ocultas). `sourceMonthKey` puede ser cualquier mes del plan (no solo el último); fuera de rango → `400 VALIDATION` con `field: 'sourceMonthKey'`. Para duplicar sobre un mes **existente** se usa `PUT /cells` desde el cliente.
→ `200 { plan, revision, conflict, cells? }` · `400 VALIDATION` · `409 MONTH_LIMIT`.

### `DELETE /api/columnar-plans/[id]/months?position=first|last` ✎ (`baseRevision` como query param)
Borra las celdas de ese mes y ajusta `start_month_key`/`month_count`. `initial_balance` no cambia.
→ `200 { plan, revision, conflict }` · `409 LAST_MONTH`.

---

## Filas

### `POST /api/columnar-plans/[id]/rows` ✎
```json
{ "baseRevision": 3, "section": "income" | "saving", "name": "Prima" }
{ "baseRevision": 3, "section": "expense", "categoryId": "uuid", "subgroupId": null }
```
Se agrega al final de su sección o subgrupo.
→ `201 { row, revision, conflict }` · `409 NAME_TAKEN` · `409 CATEGORY_ALREADY_IN_PLAN`.

### `PATCH /api/columnar-plans/[id]/rows/[rowId]` ✎
`{ baseRevision, name?, isHidden?, subgroupId? }`. `name` solo se acepta para income/saving; en una fila expense responde `400`.
→ `200 { row, revision, conflict }` · `409 NAME_TAKEN`.

### `DELETE /api/columnar-plans/[id]/rows/[rowId]?baseRevision=N` ✎
Quita la fila y sus celdas (la UI pide confirmación antes).
→ `200 { revision, conflict }`.

### `PUT /api/columnar-plans/[id]/rows/order` ✎
`{ baseRevision, items: [{ rowId, displayOrder, subgroupId: string | null }] }`. Reordena y reasigna subgrupos en un solo lote.
→ `200 { revision, conflict }`.

## Subgrupos

- `POST /api/columnar-plans/[id]/subgroups` ✎ `{ baseRevision, name }` → `201 { subgroup, revision, conflict }` · `409 NAME_TAKEN`
- `PATCH /api/columnar-plans/[id]/subgroups/[subgroupId]` ✎ `{ baseRevision, name?, displayOrder? }`
- `DELETE /api/columnar-plans/[id]/subgroups/[subgroupId]?baseRevision=N` ✎. Las filas quedan sin subgrupo (`ON DELETE SET NULL`).

---

## Celdas (lote)

### `PUT /api/columnar-plans/[id]/cells` ✎
```json
{
  "baseRevision": 41,
  "changes": [
    { "rowId": "uuid", "monthKey": 24324, "amount": "1500000" },
    { "rowId": "uuid", "monthKey": 24325, "amount": "0" }
  ],
  "createRows": [
    { "id": "client-uuid", "section": "income", "name": "Bono" },
    { "id": "client-uuid", "section": "expense", "categoryId": "uuid" }
  ]
}
```
- `changes`: 1–24 000 elementos. `amount` debe cumplir `^\d{1,12}(\.\d{1,2})?$`; `"0"` borra la celda.
- `createRows` (opcional, máx. 200): filas nuevas creadas por la precarga. Se insertan **antes** de las celdas, en la misma sentencia.
- Una sola sentencia SQL atómica (R2), que también hace `revision = revision + 1, updated_at = now()`. Los cambios con fila ajena al plan o `monthKey` fuera de rango se ignoran.

→ `200 { revision, conflict, applied: number, skipped: number }` · `409 NAME_TAKEN` (si una fila de `createRows` choca; en ese caso no se aplica nada).

---

## Precarga y comparación (solo lectura)

### `GET /api/columnar-plans/[id]/preload-source?type=simulation&sourceId=7`
### `GET /api/columnar-plans/[id]/preload-source?type=period&sourceId=<uuid>`
```json
{
  "source": { "type": "simulation", "id": "7", "name": "Sim enero" },
  "categories": [{ "categoryId": "uuid", "categoryName": "Arriendo", "amount": "1500000" }],
  "incomes": [{ "name": "Salario", "amount": "10000000" }],
  "warnings": ["NEGATIVE_CLAMPED:<categoryId>"]
}
```
- Simulación: `efectivo + credito − ahorro_efectivo − ahorro_credito`; si el resultado es negativo se usa 0 y se agrega un `warning`. Los ingresos vienen de `simulation_incomes` (los nombres repetidos se suman en el cliente).
- Periodo: `SUM(budgets.expected_amount)` por categoría, con todos los métodos de pago; los ingresos se agrupan por `description`.
→ `404 SOURCE_NOT_FOUND`.

Para listar las fuentes se reutilizan los endpoints existentes `GET /api/simulations` y `GET /api/periods`.

### `GET /api/columnar-plans/[id]/actuals`
Usa como rango los meses actuales del plan. El cruce es `periods.year*12 + periods.month` (0–11; **sin** ±1).
```json
{
  "months": [{
    "monthKey": 24324, "periodId": "uuid",
    "incomeTotal": "9800000",
    "categories": [{ "categoryId": "uuid", "budget": "1500000", "spent": "1480000" }]
  }],
  "warnings": ["DUPLICATE_PERIOD:24324"]
}
```
`spent` = `SUM(expenses.amount)` con `pending` falso o nulo y `destination_fund_id IS NULL`, sumando todos los métodos de pago (`cash`, `debit`, `credit`) (R13, FR-027). A propósito difiere del dashboard por categoría, que no excluye las transferencias. Los meses sin periodo se omiten.

---

## Archivos de ruta

```text
app/api/columnar-plans/route.ts                              GET, POST
app/api/columnar-plans/[id]/route.ts                         GET, PATCH, DELETE
app/api/columnar-plans/[id]/duplicate/route.ts               POST
app/api/columnar-plans/[id]/months/route.ts                  POST, DELETE
app/api/columnar-plans/[id]/rows/route.ts                    POST
app/api/columnar-plans/[id]/rows/order/route.ts              PUT
app/api/columnar-plans/[id]/rows/[rowId]/route.ts            PATCH, DELETE
app/api/columnar-plans/[id]/subgroups/route.ts               POST
app/api/columnar-plans/[id]/subgroups/[subgroupId]/route.ts  PATCH, DELETE
app/api/columnar-plans/[id]/cells/route.ts                   PUT
app/api/columnar-plans/[id]/preload-source/route.ts          GET
app/api/columnar-plans/[id]/actuals/route.ts                 GET
app/api/migrate-columnar-plans/route.ts                      POST (GET → 405)
```

> Nota de ruteo: `rows/order` y `rows/[rowId]` son hermanos. Next.js prioriza el segmento estático `order`, así que no hay ambigüedad.
