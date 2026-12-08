# Data Model: Plan columnar

**Feature**: `specs/001-simulacion-columnar/spec.md` · **Research**: `research.md`

Convenciones: `monthKey = year * 12 + month0` (enero = 0; misma base que `periods.month`, ver research R1). En la BD los montos son `NUMERIC(15,2)`, en la API son strings decimales y en el cliente son centavos enteros (R8).

## Diagrama

```text
columnar_plans 1 ──< columnar_plan_subgroups
      │                     │ (0..1)
      │ 1                   ▼
      └──────────────< columnar_plan_rows >──(0..1)── categories (ON DELETE SET NULL)
                            │ 1
                            └──< columnar_plan_cells   (PK row_id + month_key; disperso)

Lectura solamente: simulations, simulation_budgets, simulation_incomes,
simulation_subgroups, subgroup_categories, periods, budgets, expenses, incomes.
```

## Tablas

### `columnar_plans`

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | `UUID PK DEFAULT gen_random_uuid()` | URL `/simular-columnar/<id>` |
| `name` | `VARCHAR(80) NOT NULL` | recortado, 1–80 caracteres (FR-002a) |
| `name_normalized` | `VARCHAR(80) NOT NULL` | `normalizeName(name)`; `UNIQUE` (unicidad sin distinguir mayúsculas ni espacios) |
| `start_month_key` | `INTEGER NOT NULL` | primer mes del plan |
| `month_count` | `SMALLINT NOT NULL CHECK (month_count BETWEEN 1 AND 120)` | FR-006; nunca 0 (Edge Cases) |
| `initial_balance` | `NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (initial_balance BETWEEN -999999999999 AND 999999999999)` | puede ser negativo (FR-001); significa "saldo antes del primer mes actual" (FR-005a). En la API: `^-?\d{1,12}(\.\d{1,2})?$` |
| `view_state` | `JSONB NOT NULL DEFAULT '{}'` | estado de colapso (R4); no incrementa `revision` |
| `revision` | `INTEGER NOT NULL DEFAULT 0` | +1 en cada escritura de datos (R5) |
| `created_at`, `updated_at` | `TIMESTAMPTZ NOT NULL DEFAULT now()` | `updated_at` alimenta "última modificación" (FR-002). Se pone en `now()` en cada escritura que incrementa `revision` (lo hace `bumpRevision` y la sentencia batch); no cambia con `view_state` |

Índices: `UNIQUE (name_normalized)`, `(updated_at DESC)`.

Derivados: `endMonthKey = start_month_key + month_count − 1`; meses = `[start … end]`.

### `columnar_plan_subgroups`

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | `UUID PK DEFAULT gen_random_uuid()` | |
| `plan_id` | `UUID NOT NULL REFERENCES columnar_plans(id) ON DELETE CASCADE` | |
| `name` | `VARCHAR(60) NOT NULL` | 1–60 caracteres |
| `name_normalized` | `VARCHAR(60) NOT NULL` | `UNIQUE (plan_id, name_normalized)` (único dentro del plan) |
| `display_order` | `INTEGER NOT NULL DEFAULT 0` | |

Solo agrupa filas de la sección `expense`. Es independiente de `simulation_subgroups` (FR-009a): se copia al crear y luego no hay vínculo.

### `columnar_plan_rows`

| Columna | Tipo | Reglas |
|---|---|---|
| `id` | `UUID PK DEFAULT gen_random_uuid()` | puede generarlo el cliente (precarga, R2) |
| `plan_id` | `UUID NOT NULL REFERENCES columnar_plans(id) ON DELETE CASCADE` | |
| `section` | `VARCHAR(10) NOT NULL CHECK (section IN ('income','expense','saving'))` | orden de secciones fijo: income → expense → saving (FR-008) |
| `name` | `VARCHAR(255) NOT NULL` | income/saving: 1–60 caracteres, editable. expense: instantánea del nombre de la categoría, sincronizada al leer (R15) |
| `name_normalized` | `VARCHAR(255) NOT NULL` | |
| `category_id` | `UUID NULL REFERENCES categories(id) ON DELETE SET NULL` | obligatorio al crear una fila `expense`; `NULL` después = "categoría eliminada" |
| `subgroup_id` | `UUID NULL REFERENCES columnar_plan_subgroups(id) ON DELETE SET NULL` | solo para `expense`; si se borra el subgrupo, la fila queda "sin subgrupo" |
| `display_order` | `INTEGER NOT NULL DEFAULT 0` | orden dentro de la sección (y del subgrupo) |
| `is_hidden` | `BOOLEAN NOT NULL DEFAULT false` | oculta = no suma (FR-012), conserva montos |
| `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT now()` | |

Constraints e índices:

- `CHECK (section = 'expense' OR (category_id IS NULL AND subgroup_id IS NULL))`
- `UNIQUE (plan_id, section, name_normalized) WHERE section IN ('income','saving')` (índice parcial; el mismo nombre se permite en secciones distintas, FR-002a / US4-AS7)
- `UNIQUE (plan_id, category_id) WHERE category_id IS NOT NULL`
- `INDEX (plan_id, section, display_order)`

### `columnar_plan_cells`

| Columna | Tipo | Reglas |
|---|---|---|
| `row_id` | `UUID NOT NULL REFERENCES columnar_plan_rows(id) ON DELETE CASCADE` | |
| `month_key` | `INTEGER NOT NULL` | dentro de `[start, end]` del plan (lo valida la sentencia batch) |
| `amount` | `NUMERIC(15,2) NOT NULL CHECK (amount > 0 AND amount <= 999999999999)` | disperso: un 0 se guarda como **ausencia** de fila (R2) |

PK `(row_id, month_key)`. No se guarda `plan_id` porque se obtiene de la fila. Para leer el plan: `JOIN columnar_plan_rows r ON r.id = c.row_id WHERE r.plan_id = $1`.

## Tipos TypeScript (`types/columnar-plan.ts`)

```ts
type PlanSection = 'income' | 'expense' | 'saving';
type MonthKey = number; // year*12 + month0

interface ColumnarPlanSummary { id; name; startMonthKey; monthCount; updatedAt }
interface ColumnarPlan extends ColumnarPlanSummary {
  initialBalance: string;        // decimal string
  viewState: ColumnarViewState;
  revision: number;
}
interface ColumnarViewState {
  collapsedSections?: PlanSection[];
  collapsedSubgroupIds?: string[];
  collapsedYears?: number[];
  compareWithActual?: boolean;
}
interface ColumnarSubgroup { id; name; displayOrder }
interface ColumnarRow {
  id; section: PlanSection; name; categoryId: string | null;
  categoryDeleted: boolean;       // section==='expense' && categoryId===null
  subgroupId: string | null; displayOrder: number; isHidden: boolean;
}
interface ColumnarCell { rowId; monthKey: MonthKey; amount: string }
interface ColumnarPlanDetail { plan; subgroups; rows; cells }
```

Se definen schemas Zod para todos los bodies de la API (ver `contracts/api.md`). Los límites (80/60 caracteres, 120 meses, 999 999 999 999, ≤ 2 decimales, 24 000 cambios por lote, 200 × 120 por pegado, 20 pasos de deshacer) son constantes exportadas `COLUMNAR_LIMITS`.

## Modelo de cliente (en memoria)

- `cells: Map<string /* `${rowId}:${monthKey}` */, number /* cents */>`, ausencia = 0.
- `PlanTotals` (resultado de `computePlanTotals`, R8), todos los montos en `bigint` centavos:
  - `bySection[section][monthKey]`, `bySubgroup[subgroupId][monthKey]`
  - `net[monthKey]`, `cumulativeBalance[monthKey]`, `cumulativeSavings[monthKey]`, `availablePlusSaved[monthKey]`
  - `yearTotals[rowOrAggregateId][year]`, `rowTotal[rowOrAggregateId]`, `rowAverage[rowOrAggregateId]: bigint | null` (FR-015a). `rowOrAggregateId` es el `rowId` o el mismo identificador de `data-aggregate` de contracts/ui.md: `income`, `expense`, `saving`, `subgroup:<id>`, `net`, `cumulative` (= `cumulativeBalance`), `cumulativeSavings`, `availablePlusSaved`. Para filas de flujo: suma o promedio. Para las filas de saldo (`cumulative`, `cumulativeSavings`, `availablePlusSaved`): `yearTotals` = valor al último mes de ese año en el plan, `rowTotal` = valor al último mes del plan y `rowAverage = null`. El promedio se redondea alejándose de cero solo al formatear.
  - `firstNegativeMonthKey: MonthKey | null`
- `UndoStep { label; changes: { rowId; monthKey; before: number; after: number }[] }`, pila ≤ 20 (R11).
- `SaveState: 'idle' | 'saving' | 'saved' | 'error'` + `pendingKeys: Set<string>` (R10).

## Reglas de validación (resumen)

| Regla | Dónde | Fuente |
|---|---|---|
| Nombre de plan recortado, 1–80 caracteres, único normalizado | Zod + `UNIQUE` | FR-002a |
| Ingreso/Ahorro 1–60 caracteres, único por sección | Zod + índice parcial | FR-002a |
| Subgrupo 1–60 caracteres, único por plan | Zod + `UNIQUE` | FR-002a |
| Renombrar no se compara consigo mismo | consulta `WHERE id <> $id` / `ON CONFLICT` | FR-002a |
| Nombre de copia "(copia)", "(copia 2)"… recortando la base a ≤ 80 | `proposeCopyName()` puro | FR-002a |
| Monto ≥ 0, ≤ 999 999 999 999, ≤ 2 decimales | Zod + `CHECK` + parser único `parsePastedAmount` (celda y pegado, R6) | FR-013, Edge Cases |
| 1 ≤ meses ≤ 120; solo se elimina el primer o el último mes; nunca el único | handler + `CHECK` | FR-005, FR-006 |
| Celdas fuera de rango o de otro plan: se ignoran y se cuentan | sentencia batch | R2 |
| Error 409 `NAME_TAKEN` con `field` para mostrar el error en el mismo campo | API | FR-002a |

## Transiciones de estado

Plan: no tiene estados de ciclo de vida (existe o fue eliminado). Las transiciones de meses son:

| Acción | Efecto |
|---|---|
| Agregar mes | `month_count + 1` (si < 120) |
| Agregar año | `month_count + 12` (rechazado si > 120; no se agrega parcialmente) |
| Agregar mes anterior | `start_month_key − 1`, `month_count + 1`; `initial_balance` sin cambios (FR-005a) |
| Eliminar último mes | borra las celdas de `end`; `month_count − 1` (si > 1) |
| Eliminar primer mes | borra las celdas de `start`; `start + 1`, `month_count − 1`; `initial_balance` sin cambios |
| Duplicar mes (hacia un mes nuevo al final) | `month_count + 1` (si < 120) y copia las celdas de `source` (cualquier mes del plan; todas las filas) en el nuevo último mes, en una sola sentencia (`duplicateToNext`) |
| Duplicar mes (sobre uno existente) / Vaciar mes | lote de celdas por `PUT /cells` (deshacible) |

Fila: `visible ⇄ oculta` (toggle); `quitar` = DELETE con cascada a celdas. Fila de gasto: `vinculada → categoría eliminada` cuando la categoría se borra en la app (automático, `ON DELETE SET NULL`).
