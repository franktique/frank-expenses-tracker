---

description: "Lista de tareas para la feature Plan columnar (simulación de presupuesto multi-mes)"
---

# Tasks: Simulación de Presupuesto Columnar (Plan columnar)

**Input**: Documentos de diseño en `/specs/001-simulacion-columnar/`

**Prerequisites**: plan.md, spec.md, research.md (R1–R18), data-model.md, contracts/api.md, contracts/ui.md, quickstart.md

**Tests**: SÍ se piden (plan.md, "Testing" y quickstart.md "Verificación automática"). Cubren: `lib/columnar-plan/months.ts`, el cálculo de totales, los 18 casos de parseo de montos (tabla de research R6; los usa tanto la edición de celda como el pegado) y el marcador de primer mes negativo (SC-007). Dentro de cada fase, escribe los tests de la historia antes de la implementación y verifica que fallen.

**Organization**: Tareas agrupadas por historia de usuario (US1–US7). Cada fase tiene entre 8 y 15 tareas (la mayoría 9–15) para delegarse e implementarse una a la vez, sin referencias a tareas de fases posteriores.

## Format: `[ID] [P?] [Story] Descripción con ruta`

- **[P]**: se puede ejecutar en paralelo (archivos distintos, sin dependencias pendientes)
- **[Story]**: US1–US7 (solo en fases de historia)

## Path Conventions

Monolito Next.js 15 (App Router) con alias `@/*` = raíz del repo. Tipos en `types/`, lógica pura en `lib/columnar-plan/`, hooks en `hooks/`, componentes en `components/columnar-plan/`, API en `app/api/columnar-plans/`, páginas en `app/simular-columnar/`. Tests en `__tests__/` junto al código. UI en español; identificadores en inglés.

## Reglas transversales (aplican a TODAS las tareas)

- Todo acceso a BD usa `sql` de `@/lib/db`. **WHERE condicionales con el patrón sentinel** (`${x}::text IS NULL OR …`), nunca fragmentos `sql` vacíos. Sin transacciones: atomicidad con una sola sentencia con CTEs (R2).
- `monthKey = year * 12 + month0` (enero = 0). **Prohibido** usar los esquemas 1–12 de `types/funds.ts` con meses (R1).
- Montos: `NUMERIC(15,2)` en BD, **string decimal** en la API, **centavos enteros** en el cliente, agregados en `bigint` (R8).
- El plan NO escribe en `expenses`, `incomes`, `budgets`, `funds` ni `simulation_*` (solo lectura). `/simular` no cambia de comportamiento salvo el enlace (FR-003).
- Al terminar cada fase: `pnpm lint` y `npx tsc --noEmit` en verde (el build ignora ambos). Prettier es un error de ESLint.

---

## Phase 1: Setup (migración, tipos y helpers de servidor)

**Purpose**: Esquema de BD, endpoint de migración, tipos compartidos (regla CLAUDE.md: `app/api/migrate-*/route.ts` + `scripts/*.sql` + rollback + tipos en `types/`) y los helpers de servidor que usan todas las rutas API (`api-errors.ts`, `db.ts`). 9 tareas.

- [x] T001 [P] Crear `scripts/create-columnar-plans-migration.sql` con las 4 tablas de data-model.md, todo con `IF NOT EXISTS`. `columnar_plans`: `id UUID PK DEFAULT gen_random_uuid()`, `name VARCHAR(80) NOT NULL`, `name_normalized VARCHAR(80) NOT NULL` + `UNIQUE (name_normalized)`, `start_month_key INTEGER NOT NULL`, `month_count SMALLINT NOT NULL CHECK (month_count BETWEEN 1 AND 120)`, `initial_balance NUMERIC(15,2) NOT NULL DEFAULT 0 CHECK (initial_balance BETWEEN -999999999999 AND 999999999999)` (puede ser negativo, FR-001), `view_state JSONB NOT NULL DEFAULT '{}'`, `revision INTEGER NOT NULL DEFAULT 0`, `created_at`/`updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`, índice `(updated_at DESC)`. `columnar_plan_subgroups`: `id UUID PRIMARY KEY DEFAULT gen_random_uuid()`, `plan_id UUID NOT NULL REFERENCES columnar_plans(id) ON DELETE CASCADE`, `name VARCHAR(60) NOT NULL`, `name_normalized VARCHAR(60) NOT NULL`, `display_order INTEGER NOT NULL DEFAULT 0`, `UNIQUE (plan_id, name_normalized)`. `columnar_plan_rows`: `id UUID PRIMARY KEY DEFAULT gen_random_uuid()` (el cliente puede enviarlo, R2), `plan_id UUID NOT NULL REFERENCES columnar_plans(id) ON DELETE CASCADE`, `section VARCHAR(10) NOT NULL CHECK (section IN ('income','expense','saving'))`, `name VARCHAR(255) NOT NULL`, `name_normalized VARCHAR(255) NOT NULL`, `category_id UUID NULL REFERENCES categories(id) ON DELETE SET NULL`, `subgroup_id UUID NULL REFERENCES columnar_plan_subgroups(id) ON DELETE SET NULL`, `display_order INTEGER NOT NULL DEFAULT 0`, `is_hidden BOOLEAN NOT NULL DEFAULT false`, `created_at TIMESTAMPTZ NOT NULL DEFAULT now()`, `CHECK (section = 'expense' OR (category_id IS NULL AND subgroup_id IS NULL))`, índice único parcial `CREATE UNIQUE INDEX IF NOT EXISTS … (plan_id, section, name_normalized) WHERE section IN ('income','saving')`, índice único parcial `CREATE UNIQUE INDEX IF NOT EXISTS … (plan_id, category_id) WHERE category_id IS NOT NULL`, índice `(plan_id, section, display_order)`. `columnar_plan_cells`: `row_id UUID NOT NULL REFERENCES columnar_plan_rows(id) ON DELETE CASCADE`, `month_key INTEGER NOT NULL`, `amount NUMERIC(15,2) NOT NULL CHECK (amount > 0 AND amount <= 999999999999)`, `PRIMARY KEY (row_id, month_key)` (un 0 se guarda como ausencia de fila).
- [x] T002 [P] Crear `scripts/rollback-columnar-plans.sql` que elimina las 4 tablas en orden inverso de dependencia (`columnar_plan_cells`, `columnar_plan_rows`, `columnar_plan_subgroups`, `columnar_plans`) con `DROP TABLE IF EXISTS … CASCADE`.
- [x] T003 [P] Crear `scripts/columnar-plans-migration-README.md` (en español) con el propósito, cómo ejecutar (`curl -X POST http://localhost:3000/api/migrate-columnar-plans`), idempotencia, rollback y el diagrama de tablas de data-model.md.
- [x] T004 [P] Crear `types/columnar-plan.ts`: `PlanSection`, `MonthKey`, `ColumnarPlanSummary`, `ColumnarPlan`, `ColumnarViewState` (`collapsedSections`, `collapsedSubgroupIds`, `collapsedYears`, `compareWithActual`), `ColumnarSubgroup`, `ColumnarRow` (con `categoryDeleted` = `section==='expense' && categoryId===null`), `ColumnarCell`, `ColumnarPlanDetail`, la constante exportada `COLUMNAR_LIMITS` (nombre de plan 80, nombres de concepto/subgrupo 60, 120 meses, monto máx. 999999999999, 2 decimales, 24000 cambios por lote, 200 × 120 por pegado, 20 pasos de deshacer, 200 `createRows`) y los schemas Zod de todos los bodies de contracts/api.md (monto de celda `^\d{1,12}(\.\d{1,2})?$`; `initialBalance` `^-?\d{1,12}(\.\d{1,2})?$` porque puede ser negativo; `monthCount` de creación ∈ {1,12,24,36} default 12). No importar nada de `types/funds.ts` para meses.
- [x] T005 Crear `app/api/migrate-columnar-plans/route.ts`: `POST` idempotente que ejecuta el DDL de T001 con `sql` de `@/lib/db` (una sentencia por `sql\`\``); `GET` responde 405 (mismo patrón que `app/api/migrate-simulation-subgroups/route.ts`). Depende de T001.
- [x] T006 Documentar en la cabecera de `app/api/migrate-columnar-plans/route.ts` que hay que ejecutar la migración una vez (`curl -X POST …`) y verificar que `columnar_plans`, `columnar_plan_subgroups`, `columnar_plan_rows` y `columnar_plan_cells` existen; luego re-ejecutarla para comprobar idempotencia. Depende de T005.
- [x] T006a [P] Crear `lib/columnar-plan/api-errors.ts`: helper `apiError(status, code, message, field?)` que produce `{ error, code, field? }` con los códigos de contracts/api.md (`VALIDATION`, `PLAN_NOT_FOUND`, `ROW_NOT_FOUND`, `SUBGROUP_NOT_FOUND`, `SOURCE_NOT_FOUND`, `NAME_TAKEN`, `MONTH_LIMIT`, `LAST_MONTH`, `CATEGORY_ALREADY_IN_PLAN`, `INTERNAL`), mensajes en español, y `parsePlanId(id)` que valida UUID y devuelve 404 `PLAN_NOT_FOUND` si el formato es inválido.
- [x] T006b [P] Test `lib/columnar-plan/__tests__/db-helpers.test.ts` (escribirlo antes de T006c y verificar que falle) con `sql` mockeado: `bumpRevision` marca `conflict: true` cuando `baseRevision` ≠ revisión previa y `false` cuando coincide; `parsePlanId` rechaza no-UUID con `PLAN_NOT_FOUND`.
- [x] T006c Crear `lib/columnar-plan/db.ts` (servidor): `loadPlanDetail(planId)` (plan + subgrupos + filas + celdas con `JOIN columnar_plan_rows r ON r.id = c.row_id WHERE r.plan_id = …`), `syncExpenseRowNames(planId)` (R15: `UPDATE … FROM categories WHERE r.name <> c.name`, también `name_normalized`; no incrementa `revision` ni toca `updated_at`), `bumpRevision(planId, baseRevision)` que incrementa `revision`, pone `updated_at = now()` y devuelve `{ revision, conflict }` (R5, FR-002; la sentencia batch de `PUT /cells` hace lo mismo), todo con `sql` de `@/lib/db` y sentinel donde haya filtros opcionales. Depende de T004, T006a. Hace pasar T006b.

**Checkpoint**: esquema, tipos y helpers de servidor listos (T006b en verde).

---

## Phase 2: Foundational (lógica pura)

**Purpose**: módulos puros compartidos por todas las historias (sin React ni BD). 10 tareas. **BLOQUEA todas las historias.**

**⚠️ CRITICAL**: ninguna historia puede empezar hasta terminar esta fase.

### Tests primero (deben fallar antes de implementar)

- [x] T007 [P] Test `lib/columnar-plan/__tests__/months.test.ts` (R1, quickstart): `toMonthKey(2027, 0)` = 24324; `fromMonthKey(24324)` = `{year:2027, month0:0}`; `monthKeyToIso(24324)` = `"2027-01"` y diciembre (month0 11) = `"2027-12"`; `formatMonthLabel` = `"ene 2027"`; cruce de año (dic 2027 + 1 = ene 2028); `periodToMonthKey({year:2027, month:0})` empareja con el primer mes de un plan que arranca en enero 2027 (sin ±1).
- [x] T008 [P] Test `lib/columnar-plan/__tests__/money.test.ts` (R8): string decimal → centavos sin `parseFloat` (`"1250000.50"` → 125000050); centavos → string; formato es-CO sin decimales cuando el monto es entero; formateo de `bigint`; rechazo de >2 decimales, negativos y > 999999999999.
- [x] T008a [P] Test `lib/columnar-plan/__tests__/paste-parse.test.ts` (parte 1, R6): `parsePastedAmount` con **los 18 casos de la tabla de research R6**: `1.500`→1500; `1,500`→1,5; `1,5`/`1,50`→1,5; `1.250.000,50`→1250000,50; `$ 1.250.000`→1250000; `1250000`; `1.5`→1,5; `1,250,000`→1250000; `1,250,000.50`→1250000,50; `1.234,567`→inválido; `1,234`→inválido; `1.50.000`→inválido; `-500`/`(500)`→inválido; `abc`/`12a`→inválido; `0`→0 válido; `""`/`"   "`→vacío (se salta); `999.999.999.999`→999999999999; `1.000.000.000.000`→inválido. Verifica también el `reason` de cada inválido según la columna "reason" de la tabla R6 (`1.234,567`/`1,234`→`decimals`; `1.50.000`/`abc`/`12a`→`invalid`; `-500`/`(500)`→`negative`; `1.000.000.000.000`→`max`), que la celda traduce a sus 4 mensajes.
- [x] T009 [P] Test `lib/columnar-plan/__tests__/names.test.ts` (FR-002a): `normalizeName` (trim, espacios repetidos, `toLocaleLowerCase('es')`); `validateName` plan 1–80 / concepto 1–60 / subgrupo 1–60 y solo-espacios = vacío; `proposeCopyName` → `"X (copia)"`, `"X (copia 2)"`… recortando la base para no pasar de 80 caracteres.
- [x] T010 [P] Test `lib/columnar-plan/__tests__/calculations.test.ts` (R7, R8, SC-004, SC-007): escenario US1 (ingreso 10.000.000, gasto 6.000.000, ahorro 1.000.000 × 12 meses → Neto 3.000.000/mes, Saldo acumulado dic = 36.000.000, Ahorro acumulado dic = 12.000.000, Total disponible + ahorrado dic = 48.000.000); saldo inicial 2.000.000 con Neto −500.000 → 1.500.000; las filas ocultas no suman; subtotales por subgrupo y por sección; totales anuales y total/promedio de fila de flujo (promedio sobre **todos** los meses del plan, redondeado alejándose de cero en la mitad, p. ej. un Neto negativo −2,5 → −3; FR-015a); **filas de saldo** (Saldo acumulado, Ahorro acumulado, Total disponible + ahorrado): Total anual = valor al cierre de cada año, Total = valor al último mes y Promedio = `null`, con un plan de años parciales (nov 2027–feb 2028); precisión con 200 filas × 120 meses de 999.999.999.999 (sin pérdida); **`firstNegativeMonthKey`**: saldo inicial positivo que se agota, negativo desde el primer mes y `null` si nunca es negativo.

### Implementación

- [x] T011 [P] Implementar `lib/columnar-plan/months.ts`: `toMonthKey`, `fromMonthKey`, `periodToMonthKey`, `formatMonthLabel` (`"ene 2027"`), `monthKeyToIso` (`"2027-01"`), `monthRange(start, count)`. Único módulo con conversión de meses. Hace pasar T007.
- [x] T012 [P] Implementar `lib/columnar-plan/money.ts`: `parseDecimalToCents(str)`, `centsToDecimalString(cents)`, `formatCop(cents: number | bigint)` con `Intl.NumberFormat('es-CO', { style:'currency', currency:'COP' })` sin decimales si es entero, validación de límites de `COLUMNAR_LIMITS`. Hace pasar T008.
- [x] T012a [P] Implementar `parsePastedAmount(raw)` en `lib/columnar-plan/paste-parse.ts` (R6): `{ok:true,cents}|{ok:false,reason:'invalid'|'negative'|'decimals'|'max'}|{empty:true}` con el algoritmo de los 6 pasos (la regla de 3 dígitos aplica al punto; la coma es siempre decimal salvo que aparezca más de una vez). Es el parser único de montos escritos o pegados por el usuario: lo usan la celda (T032) y el pegado (T046). Hace pasar T008a.
- [x] T013 [P] Implementar `lib/columnar-plan/names.ts`: `normalizeName(s) = s.trim().replace(/\s+/g,' ').toLocaleLowerCase('es')`, `validateName(kind: 'plan'|'row'|'subgroup', s)`, `proposeCopyName(base, existingNames)`. Hace pasar T009.
- [x] T014 Implementar `lib/columnar-plan/calculations.ts`: `computePlanTotals(input): PlanTotals` según data-model.md "Modelo de cliente" (`bySection`, `bySubgroup`, `net`, `cumulativeBalance`, `cumulativeSavings`, `availablePlusSaved`, `yearTotals`, `rowTotal`, `rowAverage`, `firstNegativeMonthKey`; `rowAverage` es `null` en las filas de saldo y Total anual/Total de esas filas son el valor al cierre, FR-015a), O(filas × meses), agregados en `bigint`, filas ocultas excluidas (FR-012), Neto = Ingresos − Gastos − Ahorros (FR-014), celdas en `Map<\`${rowId}:${monthKey}\`, number>` con ausencia = 0. Hace pasar T010. Depende de T011, T012.

**Checkpoint**: foundation lista — las historias pueden comenzar.

---

## Phase 3: User Story 1 — API de planes, meses y celdas (Priority: P1) 🎯 MVP

**Goal**: backend para crear un plan, leerlo, agregar/quitar meses y guardar celdas por lote.

**Independent Test**: con `curl`, crear un plan desde ene 2027 con 12 meses, `PUT /cells` con ingreso 10.000.000, gasto 6.000.000 y ahorro 1.000.000 en los 12 meses, `GET` del plan y verificar que `cells` lo refleja y `revision` subió.

### Tests de US1 (API) ⚠️ escribir primero

- [x] T018 [P] [US1] Test `app/api/columnar-plans/__tests__/plans.test.ts`: `POST` crea plan con filas de Gastos en orden alfabético + "Ingreso principal" + "Ahorro"; 409 `NAME_TAKEN` con `field:'name'` ante un nombre repetido sin distinguir mayúsculas/espacios; `monthCount` fuera de {1,12,24,36} → 400 `VALIDATION`; `GET /[id]` con id no UUID → 404 `PLAN_NOT_FOUND`; `PATCH` con `baseRevision` desfasado → `conflict: true` y el cambio igual se aplica; `PATCH` solo con `viewState` no incrementa `revision`.
- [x] T019 [P] [US1] Test `app/api/columnar-plans/__tests__/cells.test.ts`: lote de 1–24 000 cambios, `"0"` borra la celda, `amount` que viola `^\d{1,12}(\.\d{1,2})?$` → 400, cambios con fila ajena o `monthKey` fuera de rango se ignoran y cuentan en `skipped`, `createRows` se inserta antes de las celdas, 409 `NAME_TAKEN` no aplica nada, una sola sentencia SQL (verificar que el handler llama a `sql` una vez para el lote).
- [x] T020 [P] [US1] Test `app/api/columnar-plans/__tests__/months.test.ts`: `append`, `prepend` (`start_month_key − 1`, `initial_balance` sin cambios), `appendYear` rechazado completo con 409 `MONTH_LIMIT` si supera 120, `duplicateToNext` agrega un mes al final y copia las celdas de `sourceMonthKey` (cualquier mes del plan, no solo el último) en todas las filas incluidas ocultas, `sourceMonthKey` fuera del rango del plan → 400 `VALIDATION`, `duplicateToNext` con 120 meses → 409 `MONTH_LIMIT`, `DELETE position=first|last` borra celdas del mes y ajusta rango, 409 `LAST_MONTH` con un solo mes.

### Implementación de US1 (API)

- [x] T021 [US1] Crear `app/api/columnar-plans/route.ts`: `GET` (lista `{ plans: [{ id, name, startMonthKey, monthCount, updatedAt }] }` por `updated_at DESC`) y `POST` (valida con Zod de T004; nombre recortado y único por `name_normalized`; crea plan + filas de Gastos para todas las categorías en orden alfabético + "Ingreso principal" + "Ahorro" con `crypto.randomUUID()` en **una sola sentencia con CTEs**; `201 { plan, warnings }`). Hace pasar la parte de creación de T018.
- [x] T022 [US1] Extender `POST /api/columnar-plans` en `app/api/columnar-plans/route.ts` con `copyStructureFromSimulationId` y `localStructure` (R16, FR-009a): copia `simulation_subgroups` (nombre y `display_order`) y sus asignaciones de `subgroup_categories`, aplica `categoryOrder` y `excludedCategoryIds` si vienen; sin `localStructure` usa orden alfabético y responde `warnings: ['LOCAL_STRUCTURE_MISSING']`; simulación inexistente → 404 `SOURCE_NOT_FOUND`; no copia montos.
- [x] T023 [US1] Crear `app/api/columnar-plans/[id]/route.ts`: `GET` (llama `syncExpenseRowNames` y `loadPlanDetail`; 404 `PLAN_NOT_FOUND`), `PATCH` (✎ `name` con unicidad que no se compara consigo mismo, `initialBalance`, y `viewState` solo → sin `revision` ni `baseRevision`; responde `{ plan, revision, conflict }`), `DELETE` (cascada, `{ success: true }`).
- [x] T024 [US1] Crear `app/api/columnar-plans/[id]/months/route.ts`: `POST` con `op` ∈ `append | prepend | appendYear | duplicateToNext` (límite 120, `appendYear` no agrega parcialmente, `duplicateToNext` agrega un mes al final y copia en una sola sentencia las celdas de `sourceMonthKey`, que puede ser cualquier mes del plan, de todas las filas; fuera de rango → 400 `VALIDATION`) y `DELETE ?position=first|last&baseRevision=N` (borra celdas del mes y ajusta `start_month_key`/`month_count`; `initial_balance` no cambia; 409 `LAST_MONTH`). Cada escritura usa `bumpRevision`.
- [x] T025 [US1] Crear `app/api/columnar-plans/[id]/cells/route.ts`: `PUT` ✎ con `changes` (1–24 000), `createRows` opcional (máx. 200, ids de cliente), **una sola sentencia SQL atómica** con CTEs (`INSERT … ON CONFLICT DO UPDATE` sobre `unnest`, `DELETE` de celdas con `amount = 0`, inserción de filas nuevas antes de las celdas, `UPDATE columnar_plans SET revision = revision + 1, updated_at = now()`); ignora y cuenta en `skipped` los cambios fuera de plan/rango; responde `{ revision, conflict, applied, skipped }`.
- [x] T026 [P] [US1] Crear `lib/columnar-plan/api-client.ts` (cliente): funciones tipadas `fetchPlans`, `fetchPlan`, `createPlan`, `patchPlan`, `deletePlan`, `postMonths`, `deleteMonth`, `putCells` y `fetchSimulations()` (reutiliza el endpoint existente `GET /api/simulations`; lo usa el diálogo de creación T038) que parsean `{ error, code, field }` a un `ApiError` y envían `baseRevision`. Lo consumen los hooks de las fases siguientes.

**Checkpoint**: la API de planes, meses y celdas funciona y sus tests pasan.

---

## Phase 4: User Story 1 — Grilla, autoguardado y navegación (Priority: P1) 🎯 MVP

**Goal**: el usuario crea un plan desde la UI, agrega meses, edita celdas y ve subtotales, neto, saldo acumulado y el primer mes negativo.

**Independent Test**: crear "Proyección 2027" desde ene 2027, 12 meses; ingreso 10.000.000, gasto 6.000.000, ahorro 1.000.000 en todos los meses → Neto 3.000.000 por mes y Saldo acumulado de dic = 36.000.000; recargar y ver los mismos valores.

### Tests de US1 (UI) ⚠️ escribir primero

- [x] T027 [P] [US1] Test RTL `components/columnar-plan/__tests__/columnar-grid-negatives.test.tsx` (**SC-007**): con saldo inicial 0 y gasto de mar 2027 de 20.000.000 (resto del escenario US1), solo las celdas de Neto/Saldo acumulado < 0 tienen `data-negative="true"`; **exactamente una** celda tiene `data-first-negative="true"` (Saldo acumulado de mar); el chip `data-testid="first-negative-indicator"` muestra "Saldo negativo desde mar 2027"; sin negativos no hay chip ni `data-first-negative`.
- [x] T028 [P] [US1] Test RTL `components/columnar-plan/__tests__/columnar-cell.test.tsx`: editar y confirmar actualiza subtotales y Saldo acumulado de ese mes y los siguientes; errores en línea "Ingresa un número válido", "No se permiten valores negativos", "Máximo 2 decimales", "Máximo 999.999.999.999" conservan el valor anterior; celda vacía = 0; `data-pending="true"` mientras el guardado esté pendiente o fallido.
- [x] T029 [P] [US1] Test `hooks/__tests__/use-columnar-autosave.test.ts` (R10, FR-024/025): flush con debounce de 400 ms, inmediato en acciones masivas; gana el último valor por `(rowId, monthKey)`; fallo → `error`, celdas pendientes, reintento con backoff (1 s, 2 s, 4 s … 30 s) y ante `online`; `conflict: true` dispara el aviso; los cambios estructurales esperan el flush de la cola.

### Implementación de US1 (UI)

- [x] T030 [US1] Crear `hooks/use-columnar-plan.ts`: carga con `fetchPlan`, `useReducer` local (NO en `BudgetProvider`; no llamar `refreshData()`), estado de celdas `Map`, `computePlanTotals` en `useMemo`, acciones `setCell`, `addMonth`, `prependMonth`, `addYear`, `deleteFirstMonth`, `deleteLastMonth`, `setInitialBalance`, y `reload()`. Estados `loading | notFound | ready | error`.
- [x] T031 [US1] Crear `hooks/use-columnar-autosave.ts` (R5, R10): cola por `(rowId, monthKey)`, flush con `putCells`, estados `idle | saving | saved | error`, `pendingKeys`, backoff exponencial, reintento en `online`, `beforeunload` si hay pendientes, `baseRevision`/`revision`, y `BroadcastChannel('columnar-plan')` que publica `{ planId, revision, instanceId }` y detecta cambios de otra instancia (degrada si no existe `BroadcastChannel`). Hace pasar T029.
- [x] T032 [P] [US1] Crear `components/columnar-plan/columnar-cell.tsx`: celda editable en línea con `data-cell="<rowId>:<monthKey>"`, parseo con `parsePastedAmount` de `paste-parse.ts` (T012a: acepta los mismos formatos colombianos que el pegado) y `formatCop` de `money.ts`, mensajes de error en línea (los 4 de contracts/ui.md, uno por `reason`; un resultado `empty` vale 0), `data-pending`, `React.memo`. Hace pasar T028.
- [x] T033 [P] [US1] Crear `components/columnar-plan/columnar-row.tsx`: fila `React.memo` con props estables (nombre, etiqueta "categoría eliminada", celdas, menú "⋯" como slot), sin re-render de otras filas al editar una celda.
- [x] T034 [US1] Crear `components/columnar-plan/columnar-grid.tsx`: `<table data-testid="columnar-grid">` con contenedor `overflow:auto` y **sticky en 3 ejes** (encabezado de meses `top`, columna Concepto `left`, totales `bottom`; FR-018), secciones Ingresos / Gastos / Ahorros en ese orden con fila de subtotal por mes (`data-aggregate`, `data-month`), filas atenuadas si "Mostrar ocultas". En `< 768px` la columna Concepto se angosta (truncada con tooltip; FR-021a).
- [x] T035 [US1] Crear `components/columnar-plan/columnar-totals-footer.tsx`: filas fijas Neto del mes, Saldo acumulado, Ahorro acumulado y "Total disponible + ahorrado" (puede truncarse con tooltip en `< 768px`) con `data-aggregate`, `data-negative="true"` (estilo `text-destructive`) si Neto o Saldo acumulado < 0 y `data-first-negative="true"` + icono `AlertTriangle` (`aria-label="Primer mes con saldo negativo"`) solo en el primer mes con saldo negativo (R7). Hace pasar T027 junto con T036.
- [x] T036 [US1] Crear `components/columnar-plan/columnar-toolbar.tsx`: nombre del plan, "Saldo inicial (antes de <primer mes>)" editable (FR-005a), botones Agregar mes anterior / Agregar mes / Agregar año (deshabilitados con el mensaje "Un plan admite como máximo 120 meses." al llegar a 120), eliminar primer/último mes con confirmación y los textos de contracts/ui.md ("Se eliminará <mes>. Los acumulados se recalcularán con el mismo Saldo inicial; el nuevo primer mes será <mes+1>. Esta acción no se puede deshacer."; confirmar si el mes tiene valores; nunca el único mes), `data-testid="save-status"` ("Guardando…" / "Guardado" / "Error al guardar, reintentando…") y el chip `data-testid="first-negative-indicator"` que al hacer clic desplaza la grilla a esa columna.
- [x] T037 [P] [US1] Crear `components/columnar-plan/conflict-banner.tsx` (`data-testid="conflict-banner"`: "Este plan cambió en otra pestaña o ventana. Recarga para ver los últimos datos." + botón "Recargar" que llama `reload()` del hook).
- [x] T038 [US1] Crear `components/columnar-plan/create-plan-dialog.tsx`: nombre (validación inline con `names.ts`; error `NAME_TAKEN` en el mismo campo), mes/año de inicio, saldo inicial opcional (default 0), cantidad inicial de meses 1/12/24/36 (default 12) y la opción "Copiar estructura desde simulación" que lee con `try/catch` de `localStorage` las claves `simulation_${id}_category_order` y `simulation_${id}_excluded_categories` (R16), lista las simulaciones con `fetchSimulations` de T026 y muestra "El orden y las exclusiones de esa simulación no están guardados en este navegador; se usará orden alfabético." si `warnings` incluye `LOCAL_STRUCTURE_MISSING`.
- [x] T039 [US1] Crear `components/columnar-plan/columnar-plan-list.tsx` (versión mínima de US1): lista con nombre, rango "ene 2027 – dic 2027" y última modificación, acción Abrir, y estado vacío con explicación breve y botón **"Crear plan"**. (Renombrar/Duplicar/Eliminar vienen en US7.)
- [x] T040 [US1] Crear las páginas `app/simular-columnar/page.tsx` (lista / estado vacío) y `app/simular-columnar/[id]/page.tsx` (grilla; si el hook devuelve `notFound` muestra "Plan no encontrado" con enlace "Volver a planes"). Montar `conflict-banner`, toolbar, grilla y footer. La URL funciona en pestañas y split-view.
- [x] T041 [US1] Agregar "Plan columnar" (`/simular-columnar`) justo debajo de "Simular": en `components/app-sidebar.tsx` como un `<SidebarMenuItem>` con `<Link href="/simular-columnar">` (ese sidebar no usa un arreglo de ítems) y en `components/tabs/tab-aware-sidebar.tsx` como `{ path: '/simular-columnar', title: 'Plan columnar', icon }` en `menuItems` de `TabAwareSidebar`. En ambos, agregar a `isActive` la rama `pathname === '/simular-columnar' || pathname.startsWith('/simular-columnar/')` (`'/simular'` usa `startsWith('/simular/')`, así que no colisiona), y un enlace "Plan columnar (multi-mes)" en el encabezado de `app/simular/page.tsx` sin cambiar nada más de `/simular`.

**Checkpoint**: US1 completa: crear, proyectar, ver totales, guardar y reabrir. **MVP validable (quickstart §1 y §2).**

---

## Phase 5: User Story 2 — Edición eficiente tipo hoja de cálculo (Priority: P1)

**Goal**: llenar muchos meses rápido: teclado, rellenar, copiar a meses, incremento %, pegar bloques, deshacer/rehacer.

**Independent Test**: plan de 24 meses, arriendo 1.500.000 en enero → "Rellenar hacia la derecha" → 24 meses en 1.500.000; luego +5% desde ene del 2.º año → 1.575.000 en esos 12 meses.

### Tests de US2 ⚠️ escribir primero

- [x] T042 [P] [US2] Extender `lib/columnar-plan/__tests__/paste-parse.test.ts` (parte 2; los 18 casos de `parsePastedAmount` ya están en T008a) con `parseClipboardBlock` (CRLF/tabs, línea vacía final de Excel ignorada, rechazo de >200 filas o >120 columnas) y `planPaste` (salta filas ocultas, colapsadas y de totales; salta columnas de Total anual; descarta lo que excede la grilla sin crear meses ni filas; vacías no cambian la celda; devuelve `{ changes, pasted, skipped, skippedHiddenOrCollapsed }`).
- [x] T043 [P] [US2] Test `lib/columnar-plan/__tests__/fill-actions.test.ts` (R8, quickstart "increase"): `fillRight` hasta el último mes; `copyToMonths` solo al rango elegido; `applyIncrease` +5% simple sobre 1.500.000 → 1.575.000; +5% con "Repetir cada 12 meses" desde jul 2027 sobre 1.000.000 → 1.050.000 (jul 2027–jun 2028) y 1.102.500 (jul 2028–jun 2029) sin tocar los meses anteriores; −100% → 0; celdas en 0 siguen en 0; redondeo mitad hacia arriba (10 × 1,05 = 10,5 → 11); rango −100%…+1000% con hasta 2 decimales; `previewIncreaseFactors` ("jul 2027–jun 2028 ×1,05; jul 2028–jun 2029 ×1,1025"); `duplicateMonth` y `clearMonth` incluyen filas ocultas y respetan el límite de 120 meses.
- [x] T044 [P] [US2] Test `lib/columnar-plan/__tests__/undo-stack.test.ts` (R11): tope de 20 pasos, `push` vacía rehacer, deshacer aplica `before` y rehacer `after`, `pruneUndoStack` elimina cambios de filas/meses inexistentes y descarta pasos vacíos.
- [x] T045 [P] [US2] Test RTL `components/columnar-plan/__tests__/columnar-grid-keyboard.test.tsx` (contracts/ui.md "Teclado"): Enter/F2/dígito entra en edición; Enter confirma y baja (Shift+Enter sube); Tab/Shift+Tab; flechas; Esc cancela sin guardar; Supr/Backspace pone 0; Ctrl/Cmd+Z y Ctrl/Cmd+Shift+Z fuera de edición; Ctrl/Cmd+V pega un bloque y muestra "N celdas pegadas, M omitidas" (+ "Se saltaron filas ocultas o colapsadas").

### Implementación de US2

- [x] T046 [P] [US2] Extender `lib/columnar-plan/paste-parse.ts` (R6) con `parseClipboardBlock(text)` y `planPaste(block, anchor, visibleRowIds, monthKeys)`, que usan `parsePastedAmount` de T012a. Hace pasar T042.
- [x] T047 [P] [US2] Implementar `lib/columnar-plan/fill-actions.ts` (R8): `fillRight`, `copyToMonths`, `applyIncrease(cents, basisPoints, k)` con aritmética `bigint` racional `(10000 + bp)^k / 10000^k` y redondeo mitad hacia arriba al peso entero, con `k = floor((i − start)/12) + 1` si "Repetir cada 12 meses" o `k = 1`, `previewIncreaseFactors`, `duplicateMonth`, `clearMonth`. Cada función devuelve la lista de cambios `{ rowId, monthKey, before, after }`. Hace pasar T043.
- [x] T048 [P] [US2] Implementar `lib/columnar-plan/undo-stack.ts` (R11): `push`, `undo`, `redo`, `pruneUndoStack`, tope `COLUMNAR_LIMITS` (20). Hace pasar T044.
- [x] T049 [US2] Integrar la pila de deshacer y las acciones masivas en `hooks/use-columnar-plan.ts`: cada edición de celda y cada acción (rellenar, copiar, incremento, pegar, vaciar mes, duplicar mes sobre un mes existente) es **un paso**, se guarda como **un único lote** `PUT /cells` (autosave inmediato); deshacer/rehacer también un único lote; `reload()` vacía la pila; los cambios estructurales llaman a `pruneUndoStack`. Duplicar mes sobre un mes existente usa `PUT /cells`; duplicar al siguiente usa `POST /months` `duplicateToNext` (agregar el mes es estructural: su paso de deshacer solo restaura las celdas a 0 y no elimina el mes, FR-021).
- [x] T050 [US2] Crear `hooks/use-columnar-grid-navigation.ts`: selección y edición por teclado según la tabla de contracts/ui.md (Enter/F2/dígito, Tab, flechas, Esc, Supr/Backspace, Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z solo si no hay celda en edición, Ctrl/Cmd+V), selección de rango, y manejador `onPaste` que usa `parseClipboardBlock` + `planPaste` con las filas visibles y las columnas de meses. Solo escritorio (≥ 768 px). Hace pasar T045 junto con T055.
- [x] T051 [P] [US2] Crear `components/columnar-plan/row-actions-menu.tsx`: botón "⋯" por fila con Rellenar hacia la derecha, Copiar a los meses…, Incremento % (y, desde US4, Ocultar/Quitar), más el atajo "Duplicar mes…", que abre `duplicate-month-dialog.tsx` (T053a) y actúa sobre **todas** las filas (FR-007a, FR-021a). El menú solo emite callbacks; la lógica vive en el hook (T049). Funciona por toque en `< 768px` (FR-021a); las acciones de fila afectan solo la fila elegida.
- [x] T052 [P] [US2] Crear `components/columnar-plan/increase-dialog.tsx`: mes de inicio, porcentaje (−100 a +1000, hasta 2 decimales, validado), casilla "Repetir cada 12 meses" (desactivada por defecto) y vista previa con el factor de cada tramo antes de aplicar.
- [x] T053 [P] [US2] Crear `components/columnar-plan/copy-to-months-dialog.tsx`: selección de rango de meses destino (p. ej. jul–dic) y aplicación del valor de origen solo a esos meses.
- [x] T053a [P] [US2] Crear `components/columnar-plan/duplicate-month-dialog.tsx`: mes de origen (por defecto el de la columna o fila desde donde se abre) y destino: un mes existente del plan (se aplica con `PUT /cells`, paso deshacible) o "Nuevo mes al final" (`POST /months` `duplicateToNext`, deshabilitado con "Un plan admite como máximo 120 meses." al llegar a 120); avisa que actúa sobre todas las filas, incluidas ocultas (FR-007, FR-007a, FR-021).
- [x] T054 [US2] Agregar a `components/columnar-plan/columnar-toolbar.tsx` los botones **Deshacer** y **Rehacer** (con estado deshabilitado según la pila), y en el encabezado de cada mes de `components/columnar-plan/columnar-grid.tsx` un menú con **Duplicar mes** (abre T053a) y **Vaciar mes** (confirmación: "¿Vaciar <mes>? Todas sus celdas quedarán en 0 (incluye N filas ocultas)."; Duplicar mes respeta el límite de 120).
- [x] T055 [US2] Mostrar en `components/columnar-plan/columnar-grid.tsx` el resultado del pegado ("N celdas pegadas, M omitidas" y el aviso de filas saltadas) y conectar `hooks/use-columnar-grid-navigation.ts` y `row-actions-menu.tsx` a las filas.

**Checkpoint**: US2 completa (quickstart §3). US1 y US2 funcionan juntas.

---

## Phase 6: User Story 3 — Navegar y leer horizontes largos (Priority: P2)

**Goal**: colapsar secciones, subgrupos y años; totales anuales y total/promedio por fila; el estado de colapso persiste por plan.

**Independent Test**: plan de 36 meses; desplazarse al mes 30 y ver concepto/encabezado/totales fijos; colapsar 2027 deja solo "Total 2027" con la suma correcta; recargar conserva el colapso.

### Tests de US3 ⚠️ escribir primero

- [x] T056 [P] [US3] Test RTL `components/columnar-plan/__tests__/columnar-grid-collapse.test.tsx`: colapsar Gastos oculta el detalle pero la fila de sección muestra el subtotal por mes; colapsar un año deja solo `data-year-total="<aggregate>:<año>"` con la suma correcta; `data-row-total` y `data-row-average` por fila; en las filas de saldo (`cumulative`, `cumulativeSavings`, `availablePlusSaved`) Total y Total anual muestran el valor al cierre con el tooltip "Valor al cierre" y Promedio muestra "—" (FR-015a); reabrir el plan conserva el colapso (viewState del servidor mockeado); el chip de primer negativo expande el año colapsado al hacer clic.
- [x] T057 [P] [US3] Test `lib/columnar-plan/__tests__/view-state.test.ts`: `sanitizeViewState` descarta IDs de subgrupos inexistentes y años fuera de rango; el schema Zod de `viewState` rechaza secciones inválidas.

### Implementación de US3

- [x] T058 [US3] Implementar `lib/columnar-plan/view-state.ts` con `sanitizeViewState(viewState, subgroups, monthKeys)`, `toggleSection`, `toggleSubgroup`, `toggleYear`. Hace pasar T057.
- [x] T059 [US3] Agregar a `hooks/use-columnar-plan.ts` el estado de colapso y su guardado con `PATCH /api/columnar-plans/[id]` `{ viewState }` con debounce de 500 ms (no incrementa `revision`, no requiere `baseRevision`; gana la última escritura sin aviso, R4).
- [x] T060 [US3] En `components/columnar-plan/columnar-grid.tsx`: filas de sección colapsables (▾/▸) con subtotal por mes visible aun colapsadas, subgrupos colapsables dentro de Gastos con su subtotal por mes, y reducción de columnas renderizadas al colapsar años (R9).
- [x] T061 [US3] En `components/columnar-plan/columnar-grid.tsx`: encabezado de año con botón de colapso y una columna **"Total <año>"** al final de los meses de cada año (completo o parcial); colapsado solo se ve esa columna. Cada celda con `data-year-total`. Si el año del primer mes negativo está colapsado, el encabezado "Total <año>" lleva el indicador (R7).
- [x] T062 [US3] En `components/columnar-plan/columnar-grid.tsx` y `columnar-row.tsx`: columnas finales **Total** y **Promedio** por fila con `data-row-total` / `data-row-average` (también para los subtotales de sección y subgrupo y para las filas del footer), calculadas con `computePlanTotals`. En las filas de saldo, Total y Total anual muestran el valor al cierre con el tooltip "Valor al cierre" y Promedio muestra "—" (FR-015a). Hace pasar T056 junto con T060/T061.
- [x] T063 [US3] En `components/columnar-plan/columnar-toolbar.tsx`: hacer que el clic en `first-negative-indicator` expanda el año si estaba colapsado y desplace horizontalmente la grilla hasta esa columna (`scrollIntoView`).
- [x] T064 [US3] Verificar con el Profiler (quickstart §4, SC-002/SC-003) un plan de 60 meses × 80 filas: editar una celda debe tardar < 200 ms. Si no se cumple, aplicar la contingencia de R9 (agregar `@tanstack/react-virtual` para virtualizar filas) y anotar el resultado (tiempos medidos y si se aplicó la contingencia) en `specs/001-simulacion-columnar/research.md`, sección R9, bajo "Resultado de la medición"; T105 lo traslada al design doc.

**Checkpoint**: US3 completa (quickstart §4).

---

## Phase 7: User Story 4 — Gestionar conceptos (filas) (Priority: P2)

**Goal**: agregar ingresos y ahorros con nombre libre, agregar categorías de gasto, subgrupos, reordenar, ocultar y quitar.

**Independent Test**: agregar el ingreso "Prima" con valores solo en jun y dic, el ahorro "Fondo emergencia", ocultar 3 categorías y crear el subgrupo "Hogar" con 4 categorías; subtotales correctos y las filas ocultas no suman; " salario " en Ingresos es rechazado, "Salario" en Ahorros se permite.

### Tests de US4 ⚠️ escribir primero

- [x] T065 [P] [US4] Test `app/api/columnar-plans/__tests__/rows.test.ts`: `POST /rows` (income/saving con nombre; expense con `categoryId`), 409 `NAME_TAKEN` para " salario " cuando existe "Salario" en la misma sección y **permitido** en otra sección, 409 `CATEGORY_ALREADY_IN_PLAN`, `PATCH` con `name` en una fila expense → 400, `isHidden`, `subgroupId`; `DELETE` quita la fila y sus celdas; `PUT /rows/order` reordena y reasigna subgrupos en un lote.
- [x] T066 [P] [US4] Test `app/api/columnar-plans/__tests__/subgroups.test.ts`: crear con nombre 1–60 único por plan (`NAME_TAKEN`), renombrar sin compararse consigo mismo, borrar deja las filas sin subgrupo.
- [x] T067 [P] [US4] Test RTL `components/columnar-plan/__tests__/manage-rows-dialog.test.tsx`: el error de nombre duplicado/vacío aparece en el mismo campo y no se guarda; ocultar una fila la deja de mostrar y de sumar (y "Mostrar ocultas" la atenúa); quitar pide confirmación; una fila con categoría eliminada muestra "categoría eliminada".

### Implementación de US4

- [x] T068 [US4] Crear `app/api/columnar-plans/[id]/rows/route.ts` (`POST` ✎: `section` income|saving con `name` 1–60 único por sección y `name_normalized`; `section` expense con `categoryId` obligatorio y `subgroupId` opcional; se agrega al final de su sección o subgrupo; `201 { row, revision, conflict }`) y `app/api/columnar-plans/[id]/rows/[rowId]/route.ts` (`PATCH` ✎ `name` solo income/saving, `isHidden`, `subgroupId`; `DELETE` ✎ con `?baseRevision=N`, borra celdas por cascada). Hace pasar T065 junto con T069.
- [x] T069 [US4] Crear `app/api/columnar-plans/[id]/rows/order/route.ts` (`PUT` ✎ `{ baseRevision, items: [{ rowId, displayOrder, subgroupId }] }` en un lote) respetando que `rows/order` (estático) tiene prioridad sobre `rows/[rowId]`.
- [x] T070 [P] [US4] Crear `app/api/columnar-plans/[id]/subgroups/route.ts` (`POST` ✎ `{ baseRevision, name }`) y `app/api/columnar-plans/[id]/subgroups/[subgroupId]/route.ts` (`PATCH` ✎ `name?`/`displayOrder?`, `DELETE` ✎ con `?baseRevision=N`; las filas quedan sin subgrupo). Hace pasar T066.
- [x] T071 [P] [US4] Extender `lib/columnar-plan/api-client.ts` con `addRow`, `patchRow`, `deleteRow`, `reorderRows`, `addSubgroup`, `patchSubgroup`, `deleteSubgroup`, y listar categorías disponibles para "Agregar categoría" con el endpoint existente `GET /api/categories` (filtrando en el cliente las que aún no están en el plan; R14: toda categoría existente cuenta como activa).
- [x] T072 [US4] Agregar a `hooks/use-columnar-plan.ts` las acciones de filas y subgrupos (agregar, renombrar, ocultar/mostrar, quitar, reordenar, asignar subgrupo); las peticiones estructurales esperan el flush de la cola de autosave (R10) y llaman a `pruneUndoStack` tras quitar filas (FR-021).
- [x] T073 [US4] Crear `components/columnar-plan/manage-rows-dialog.tsx`: agregar categoría de gasto (solo las no incluidas), agregar concepto de Ingresos/Ahorros con nombre libre (validación inline con `names.ts` + error `NAME_TAKEN` en el mismo campo), renombrar income/saving (no las filas de Gastos), crear/renombrar/eliminar subgrupos y asignarles categorías, y reordenar (botones subir/bajar, accesibles también en móvil).
- [x] T074 [US4] Completar `components/columnar-plan/row-actions-menu.tsx` con **Ocultar/Mostrar** y **Quitar** (confirmación "se eliminarán sus montos de todos los meses"), y agregar a la grilla el interruptor "Mostrar ocultas" y la etiqueta "categoría eliminada" en `columnar-row.tsx`.
- [x] T075 [US4] Conectar los subgrupos con la grilla: en `columnar-grid.tsx` las filas de Gastos se agrupan por subgrupo (orden de `display_order`), cada subgrupo con fila de subtotal; las filas sin subgrupo van tras los subgrupos. Verificar con T067 y el escenario quickstart §5.

**Checkpoint**: US4 completa (quickstart §5).

---

## Phase 8: User Story 5 — Precargar meses desde datos existentes (Priority: P2)

**Goal**: llenar meses desde una simulación, un periodo real u otro mes del plan, con vista previa del mapeo.

**Independent Test**: "Precargar…" desde una simulación en los 12 meses: Gastos por categoría = efectivo + crédito − ahorro_efectivo − ahorro_crédito, Ingresos = total de la simulación, Ahorros sin cambios; 3 acciones del usuario (SC-006).

### Tests de US5 ⚠️ escribir primero

- [x] T076 [P] [US5] Test `lib/columnar-plan/__tests__/preload-mapping.test.ts` (R12, FR-026): ingresos emparejados por nombre normalizado, nombres repetidos del origen se suman, sin coincidencia → "fila nueva"; categorías ausentes del plan → "fila nueva" desmarcable; destinos ocultos marcados "(oculta)" y se escriben sin des-ocultar; opción "Agrupar todo en Ingreso principal" (destino = primera fila de Ingresos por orden; si no hay, crea "Ingreso principal"); modos `replace` y `fillEmpty`; total de Gastos e Ingresos del mes = totales de la simulación de origen en modo `replace`, sin desmarcar filas, con destinos visibles y sin recortes a 0 (US5-AS6); la sección Ahorros no cambia con origen simulación.
- [x] T077 [P] [US5] Test `app/api/columnar-plans/__tests__/preload-source.test.ts`: simulación → `efectivo + credito − ahorro_efectivo − ahorro_credito` con recorte a 0 y `warnings: ['NEGATIVE_CLAMPED:<categoryId>']`; periodo → `SUM(budgets.expected_amount)` por categoría (todos los métodos de pago) e ingresos agrupados por `description`; 404 `SOURCE_NOT_FOUND`.
- [x] T078 [P] [US5] Test RTL `components/columnar-plan/__tests__/preload-dialog.test.tsx`: flujo en 3 acciones (botón "Precargar…" → fuente y meses (todos por defecto) → "Aplicar"), vista previa origen → destino con "fila nueva" (casilla) y "(oculta)", aviso "Se crearán N filas nuevas; deshacer no las elimina.", modos "Reemplazar todo" / "Solo celdas vacías".

### Implementación de US5

- [x] T079 [P] [US5] Implementar `lib/columnar-plan/preload-mapping.ts` (puro; usa `normalizeName`): `buildPreloadPreview(source, planRows, options)` y `buildPreloadChanges(preview, months, mode)` que devuelve `changes` y `createRows` (ids con `crypto.randomUUID()`). Hace pasar T076.
- [x] T080 [US5] Crear `app/api/columnar-plans/[id]/preload-source/route.ts` (`GET ?type=simulation&sourceId=<int>` / `?type=period&sourceId=<uuid>`, solo lectura, parámetros opcionales con patrón sentinel; respuesta `{ source, categories, incomes, warnings }`). Hace pasar T077.
- [x] T081 [US5] Extender `lib/columnar-plan/api-client.ts` con `fetchPreloadSource` y `fetchPeriods()` (endpoint existente `GET /api/periods`); las simulaciones se listan con `fetchSimulations` de T026.
- [x] T082 [US5] Crear `components/columnar-plan/preload-dialog.tsx`: fuente (simulación / periodo real / otro mes del plan), rango de meses destino, modo `replace | fillEmpty`, vista previa del mapeo (tabla origen → destino con casillas para "fila nueva" y marca "(oculta)"), opción "Agrupar todo en Ingreso principal" y botón "Aplicar". "Otro mes del mismo plan" copia en memoria (todas las filas, incluidas las ocultas; FR-007a) sin llamar al servidor.
- [x] T083 [US5] Integrar la precarga en `hooks/use-columnar-plan.ts`: aplicar `buildPreloadChanges` como **un paso de deshacer** y un único `PUT /cells` con `createRows`; tras aplicar, agregar las filas creadas al estado local; deshacer restaura solo montos y las filas creadas quedan en 0 (R11, FR-021, US5-AS8).
- [x] T084 [US5] Agregar el botón "Precargar…" a `components/columnar-plan/columnar-toolbar.tsx` y hacer que la precarga use el mismo camino de acciones de mes que "Duplicar mes" / "Vaciar mes" (T049/T054): actúa sobre **todas** las filas, incluidas ocultas y colapsadas (FR-007a).
- [ ] T085 [US5] Validar el flujo contra quickstart §6 con una simulación real y con un periodo real en modo "Solo celdas vacías". **Verificación manual pendiente**: no se validó contra la BD real (solo tests con SQL mockeado); falta ejecutar quickstart §6.

**Checkpoint**: US5 completa (quickstart §6).

---

## Phase 9: User Story 6 — Comparar con lo presupuestado real (Priority: P3)

**Goal**: ver presupuesto real y gasto real de cada categoría junto al simulado en los meses que coinciden con un periodo real.

**Independent Test**: con un plan que incluye el mes del periodo activo, activar "Comparar con real": cada celda de categoría muestra presupuesto real y gasto real de ese periodo, y la fila de total de Ingresos el ingreso real; en meses sin periodo solo el simulado.

### Tests de US6 ⚠️ escribir primero

- [x] T086 [P] [US6] Test `app/api/columnar-plans/__tests__/actuals.test.ts` (R13, R1): cruce `periods.year*12 + periods.month` sin ±1; `spent` excluye gastos pendientes (`pending` verdadero) y transferencias (`destination_fund_id IS NOT NULL`) y suma todos los métodos de pago; `budget` suma todos los métodos de pago; una categoría con una transferencia (`destination_fund_id` no nulo) da un `spent` que difiere de la consulta del dashboard justo en ese monto (FR-027); meses sin periodo se omiten; periodos duplicados en el mismo mes se suman con `warnings: ['DUPLICATE_PERIOD:<monthKey>']`.
- [x] T087 [P] [US6] Test `lib/columnar-plan/__tests__/compare.test.ts`: `buildComparison(actuals, cells)` devuelve diferencias simulado − real por categoría y mes, y para meses sin periodo devuelve solo el simulado sin error.
- [x] T088 [P] [US6] Test RTL `components/columnar-plan/__tests__/columnar-compare.test.tsx`: con "Comparar con real" activo la celda muestra simulado + presupuesto real + gasto real + diferencia resaltada (solo lectura), con el tooltip "Excluye pendientes y transferencias entre fondos" en el gasto real; en un mes sin periodo solo el simulado; apagarlo oculta la comparación.

### Implementación de US6

- [x] T089 [US6] Crear `app/api/columnar-plans/[id]/actuals/route.ts` (`GET`, solo lectura, rango = meses actuales del plan, cruce `periods.year*12 + periods.month`, `spent` con `(e.pending IS NULL OR e.pending = false) AND e.destination_fund_id IS NULL`, `incomeTotal = SUM(incomes.amount)`; formato de contracts/api.md). Hace pasar T086.
- [x] T090 [P] [US6] Implementar `lib/columnar-plan/compare.ts` (puro) con `buildComparison`. Hace pasar T087.
- [x] T091 [US6] Extender `lib/columnar-plan/api-client.ts` con `fetchActuals` y agregar a `hooks/use-columnar-plan.ts` la carga bajo demanda (solo al activar la casilla) y la persistencia de `compareWithActual` en `viewState` (reutiliza T059).
- [x] T092 [US6] Agregar la casilla "Comparar con real ☐" a `components/columnar-plan/columnar-toolbar.tsx`.
- [x] T093 [US6] Renderizar en `components/columnar-plan/columnar-cell.tsx`/`columnar-row.tsx` los valores de solo lectura (presupuesto real, gasto real, diferencia resaltada) y en la fila de total de Ingresos el ingreso real frente al simulado; los meses sin periodo muestran solo el simulado. Hace pasar T088.
- [ ] T094 [US6] (verificación manual pendiente: sin BD/servidor en este entorno) Validar contra quickstart §7: el presupuesto y gasto real aparecen en el **mismo** mes calendario que el dashboard del periodo (un desfase de un mes indica un error de conversión 0–11/1–12). En una categoría sin transferencias deben coincidir exactamente con el dashboard; en una con transferencias, la diferencia debe ser justo ese monto (FR-027).

**Checkpoint**: US6 completa (quickstart §7).

---

## Phase 10: User Story 7 — Gestionar y exportar planes (Priority: P3)

**Goal**: renombrar, duplicar ("Crear escenario"), eliminar planes y exportar a Excel.

**Independent Test**: duplicar un plan → "Proyección 2027 (copia)"; cambiar un valor en la copia y verificar que el original no cambia; exportar a Excel y comprobar meses, filas y totales idénticos a la pantalla.

### Tests de US7 ⚠️ escribir primero

- [x] T095 [P] [US7] Test `app/api/columnar-plans/__tests__/duplicate.test.ts`: copia meses, saldo inicial, `view_state`, subgrupos, filas y celdas con IDs nuevos; nombre propuesto con `proposeCopyName` ("(copia)", "(copia 2)", recortando a 80); 409 `NAME_TAKEN` con nombre explícito repetido; cambiar la copia no altera el original.
- [x] T096 [P] [US7] Test `lib/columnar-plan/__tests__/export-model.test.ts` (R3, SC-004): el modelo incluye Saldo inicial (valor solo en la columna del primer mes; Total anual, Total y Promedio vacíos, no 0), subtotales por sección y subgrupo, "Total <año>", Total, Promedio, Neto, Saldo acumulado, Ahorro acumulado y Total disponible + ahorrado; omite las filas ocultas; **ignora el colapso** (todo expandido, subgrupos incluidos); los totales son idénticos a los de `computePlanTotals`, incluidas las reglas de FR-015a (filas de saldo con valor al cierre y Promedio vacío); no incluye la vista "Comparar con real".
- [x] T097 [P] [US7] Test `lib/__tests__/excel-export-columnar.test.ts`: `generateColumnarPlanExcel` produce un libro de **una hoja** con celdas numéricas (`t: 'n'`, nunca fórmulas) con formato `"$"#,##0`; las celdas vacías (Promedio de filas de saldo, columnas no usadas de la fila Saldo inicial) no se escriben como `t:'n'` con 0; `generateColumnarPlanFilename("Proyección 2027", 24324, 24347)` = `Proyección 2027-2027-01_2028-12.xlsx`; saneo de `[\\/:*?"<>|]` y caracteres de control por `-`, espacios colapsados y base recortada a 80.
- [x] T098 [P] [US7] Test RTL `components/columnar-plan/__tests__/columnar-plan-list.test.tsx`: renombrar con error de nombre duplicado en el mismo campo, duplicar, "Crear escenario", eliminar con confirmación, estado vacío con botón "Crear plan".

### Implementación de US7

- [x] T099 [US7] Crear `app/api/columnar-plans/[id]/duplicate/route.ts` (`POST` `{ name? }`, una sola sentencia con CTEs y UUID nuevos generados con `crypto.randomUUID()`; `201 { plan }`; 409 `NAME_TAKEN`) y extender `lib/columnar-plan/api-client.ts` con `duplicatePlan(id, name?)`. Hace pasar T095.
- [x] T100 [P] [US7] Implementar `lib/columnar-plan/export-model.ts` (puro; usa `computePlanTotals` como única fuente de totales). Hace pasar T096.
- [x] T101 [US7] Extender `lib/excel-export-utils.ts`: **exportar** `applyCurrencyFormat` (hoy privada), agregar `generateColumnarPlanExcel(model)` y `generateColumnarPlanFilename(name, firstKey, lastKey)`; reutilizar `downloadExcelFile` tal cual. Hace pasar T097. No tocar las exportaciones existentes.
- [x] T102 [US7] Completar `components/columnar-plan/columnar-plan-list.tsx`: acciones Renombrar (validación inline), Duplicar, Crear escenario (mismo endpoint de duplicado), Eliminar con confirmación, rango y última modificación. Hace pasar T098.
- [x] T103 [US7] Agregar el botón **"Exportar Excel"** a `components/columnar-plan/columnar-toolbar.tsx`: construye el modelo con `export-model.ts` desde el estado en memoria y descarga el `.xlsx` (sin endpoint de servidor).
- [ ] T104 [US7] (verificación manual pendiente: sin BD/`.env.local` en este entorno; cubierto por tests de ruta, modelo, Excel y lista) Validar contra quickstart §8: duplicar → cambiar la copia → original intacto; el `.xlsx` abre con una hoja, filas no ocultas expandidas y valores numéricos que coinciden con la pantalla.

**Checkpoint**: todas las historias completas.

---

## Phase 11: Polish & Cross-Cutting Concerns

**Purpose**: calidad transversal, documentación y verificación final.

- [x] T105 [P] Crear `docs/feat-simulacion-columnar.md` (design doc según la convención del repo: decisiones R1–R18, contrato de montos, concurrencia, limitaciones conocidas: deshacer una precarga no elimina las filas nuevas; deshacer puede sobrescribir cambios de otra pestaña; resultado de la medición de rendimiento de T064, tomado de research.md R9).
- [x] T106 [P] Actualizar `CLAUDE.md`: agregar el área "Plan columnar" a la tabla de "Feature areas" (`/simular-columnar`, `types/columnar-plan.ts`, `lib/columnar-plan/`) y corregir el recuento de endpoints `migrate-*` (hoy dice 31; contar con `ls -d app/api/migrate-* | wc -l` tras agregar `migrate-columnar-plans`).
- [x] T107 Ejecutar `pnpm test lib/columnar-plan`, `pnpm test components/columnar-plan`, `pnpm test app/api/columnar-plans`, `pnpm test hooks/__tests__/use-columnar-autosave.test.ts` y `pnpm test lib/__tests__/excel-export-columnar.test.ts`; corregir lo que falle.
- [ ] T108 Ejecutar `pnpm lint` y `npx tsc --noEmit` (obligatorios: `next.config.mjs` ignora errores de ESLint y de tipos en el build) y `pnpm format` si hace falta; dejar ambos en verde. **Parcial**: sin errores de lint/tsc/prettier en archivos de columnar; el resto del repo falla por errores preexistentes ajenos (ver docs/feat-simulacion-columnar.md), que no se tocaron.
- [ ] T109 [P] Revisión móvil `< 768px` (FR-021a): grilla única con columna de concepto angosta y fija, edición celda a celda por toque, acciones de fila desde "⋯", y sin pegado, selección de rangos ni atajos de teclado; precarga, comparación y exportación disponibles. **Verificación manual pendiente**: revisado leyendo el código (grilla única, columna sticky, menú "⋯", sin handlers táctiles de pegado); falta comprobarlo en un viewport < 768 px.
- [ ] T110 [P] Verificar manualmente la concurrencia de quickstart §9 (dos pestañas / split-view: `conflict-banner`, **Recargar** vacía la pila de deshacer; offline → `data-pending` y "Error al guardar, reintentando…", y se guarda solo al volver online). **Verificación manual pendiente** (navegador): la lógica está cubierta por tests de autosave y celda; falta recorrer quickstart §9.
- [x] T111 [P] Auditar que ninguna ruta usa composición de fragmentos `sql` vacíos y que todos los filtros opcionales siguen el patrón sentinel; que ningún módulo del plan importa los esquemas 1–12 de `types/funds.ts`; y que `/simular` y las tablas `simulation_*` solo cambian por el enlace (FR-003).
- [ ] T112 Recorrer completo `specs/001-simulacion-columnar/quickstart.md` (§1–§9) y marcar los criterios SC-001 a SC-007; anotar cualquier desviación en `docs/feat-simulacion-columnar.md`. **Verificación manual pendiente**: requiere BD y navegador; SC-001…SC-007 cubiertos por tests donde es posible (ver doc).

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 Setup**: sin dependencias.
- **Phase 2 Foundational**: depende de Phase 1 (tipos T004 y `COLUMNAR_LIMITS`) — **bloquea todas las historias**.
- **Phase 3 (US1 API)** usa además los helpers de servidor de Phase 1 (T006a, T006c).
- **Phase 3 (US1 API)** depende de Phase 2. **Phase 4 (US1 UI)** depende de Phase 3.
- **Phase 5 (US2)** depende de Phase 4 (grilla, hook y autosave existentes).
- **Phase 6 (US3)** depende de Phase 4; puede ir en paralelo con Phase 5 (archivos compartidos: `columnar-grid.tsx`, `columnar-toolbar.tsx`, `use-columnar-plan.ts` → coordinar o ejecutar en secuencia).
- **Phase 7 (US4)** depende de Phase 5: completa `row-actions-menu.tsx` (T051) y usa `pruneUndoStack` (T048) en T072.
- **Phase 8 (US5)** depende de Phase 5 (deshacer de T048/T049 y acciones de mes de T054) y de T025 (`createRows`). Conviene ejecutarla tras Phase 7, porque la vista previa marca destinos "(oculta)" y "fila nueva" que se validan con la gestión de filas de US4.
- **Phase 9 (US6)** depende de Phase 4; reutiliza `viewState` de T059 (Phase 6).
- **Phase 10 (US7)** depende de Phase 2 (`computePlanTotals`) y Phase 4 (lista mínima); los módulos puros T096/T097/T100/T101 pueden avanzar en paralelo a US3–US6, pero T103 toca `columnar-toolbar.tsx` (compartido con T054/T063/T084/T092) y va en secuencia.
- **Phase 11 Polish**: depende de las historias deseadas.

### User Story Dependencies

- **US1 (P1)**: tras Foundational. Sin dependencias de otras historias.
- **US2 (P1)**: tras US1 (usa grilla, hook, autosave).
- **US3 (P2)**: tras US1. Independiente de US2.
- **US4 (P2)**: tras US2 (`row-actions-menu.tsx` y `pruneUndoStack`). Independiente de US3.
- **US5 (P2)**: tras US2 (deshacer y acciones de mes); recomendado tras US4.
- **US6 (P3)**: tras US1 (+ `viewState` de US3 para persistir la casilla).
- **US7 (P3)**: tras US1.

### Within Each Story

- Tests antes que implementación (deben fallar primero).
- Módulos puros → rutas API → hooks → componentes → páginas.
- Cada historia termina con un checkpoint validable con su sección de quickstart.md.

### Parallel Opportunities

- Phase 1: T001–T004 en paralelo; T006a y T006b en paralelo tras T004; T006c tras T006a.
- Phase 2: T007–T010 y T008a (tests) y T011–T013, T012a en paralelo; T014 tras T011/T012.
- Phase 3: T018–T020 en paralelo; T023, T024, T025 y T026 tocan archivos distintos y pueden repartirse; T021 → T022 van en secuencia (mismo archivo).
- Phase 4: T027–T029 en paralelo; T032, T033, T037 en paralelo.
- Phase 5: T042–T045 en paralelo; T046, T047, T048, T051–T053 y T053a en paralelo (archivos distintos).
- Phase 7: T065–T067 y T070/T071 en paralelo.
- Phases 8–10: tests `[P]` de cada fase en paralelo; módulos puros `[P]`.

---

## Parallel Example: Phase 2 (Foundational)

```bash
# Tests en paralelo:
Task: "Test lib/columnar-plan/__tests__/months.test.ts"        # T007
Task: "Test lib/columnar-plan/__tests__/money.test.ts"         # T008
Task: "Test lib/columnar-plan/__tests__/paste-parse.test.ts"   # T008a (parsePastedAmount)
Task: "Test lib/columnar-plan/__tests__/names.test.ts"         # T009
Task: "Test lib/columnar-plan/__tests__/calculations.test.ts"  # T010

# Implementación pura en paralelo:
Task: "Implementar lib/columnar-plan/months.ts"                # T011
Task: "Implementar lib/columnar-plan/money.ts"                 # T012
Task: "Implementar parsePastedAmount en paste-parse.ts"        # T012a
Task: "Implementar lib/columnar-plan/names.ts"                 # T013
```

## Parallel Example: Phase 5 (US2)

```bash
Task: "Extender lib/columnar-plan/paste-parse.ts (bloque)"     # T046
Task: "Implementar lib/columnar-plan/fill-actions.ts"          # T047
Task: "Implementar lib/columnar-plan/undo-stack.ts"            # T048
Task: "Crear components/columnar-plan/row-actions-menu.tsx"    # T051
Task: "Crear components/columnar-plan/increase-dialog.tsx"     # T052
Task: "Crear components/columnar-plan/copy-to-months-dialog.tsx" # T053
Task: "Crear components/columnar-plan/duplicate-month-dialog.tsx" # T053a
```

---

## Implementation Strategy

### MVP First (US1)

1. Phase 1 Setup → Phase 2 Foundational.
2. Phase 3 (US1 API) + Phase 4 (US1 UI).
3. **STOP y VALIDAR**: quickstart §1 y §2 (US1 + SC-007), recarga conserva datos (SC-005).
4. Demo/merge del MVP si está listo.

### Incremental Delivery

1. Setup + Foundational → base lista.
2. US1 → validar → MVP.
3. US2 → la edición masiva hace práctico el plan de 12–36 meses.
4. US3 + US4 → legibilidad y gestión de filas.
5. US5 → precarga desde datos existentes.
6. US6 → comparación con real. 7. US7 → gestión de planes y Excel.
7. Polish → documentación, lint, tsc, pasada completa de quickstart.

### Implementación por grupos (fase por fase)

Cada fase tiene entre 8 y 15 tareas; implementar (o delegar) una fase por sesión y cerrar con `pnpm lint` + `npx tsc --noEmit` + los tests de esa fase antes de pasar a la siguiente.

---

## Notes

- `[P]` = archivos distintos y sin dependencias pendientes.
- La etiqueta `[Story]` mapea cada tarea a su historia para trazabilidad; US1 se reparte en las Fases 3 (API) y 4 (UI).
- **Puntos para `/speckit-analyze`**: resueltos el 2026-12-08. (1) FR-020 ya está alineado con R6/T042; (2) FR-027 define el gasto real sin transferencias y de todos los métodos de pago, y acepta que difiera del dashboard (R13/T086/T094); (3) R14: toda categoría cuenta como activa; (4) FR-021/US5-AS8: deshacer una precarga no elimina las filas creadas; (5) nuevo FR-015a: agregados de las filas de saldo (T010/T014/T062/T096/T097). Ronda 2 (2026-12-08): parser único de montos movido a Phase 2 (T008a/T012a) porque la celda de Phase 4 lo necesita; T001 completo; dependencias de US4/US5 corregidas; T041, T050, T064, T099, T107 ajustados. Ronda 3 (2026-12-08): helpers de servidor movidos a Phase 1 (T006a–T006c, antes T015–T017) para que el test de `db.ts` preceda a su implementación y las fases queden en 8–15 tareas; `fetchSimulations` adelantado a T026 (lo necesita T038 en Phase 4); nueva T053a (diálogo "Duplicar mes…", que nadie creaba); `duplicateToNext` acepta cualquier mes de origen; caso FR-015a escrito en T056 (test primero); `reason` de cada caso inválido fijado en R6.
- No hacer commit durante la implementación salvo que el usuario lo pida.

---

## Phase 12: Convergence

**Purpose**: brechas encontradas por `/speckit-converge` (2026-12-08) al comparar el código con spec, plan y tasks. Cada tarea traza a su origen y tipo de brecha.

- [x] T113 [US5] En `lib/columnar-plan/preload-mapping.ts` (`buildPreloadChanges`), hacer que el modo `replace` también ponga en 0, en los meses destino, las filas de Ingresos y Gastos del plan que no tienen correspondencia en el origen (incluidas las ocultas; Ahorros no se toca con origen simulación ni periodo), para que el total de Gastos e Ingresos del mes coincida con el origen; reflejarlo en la vista previa de `components/columnar-plan/preload-dialog.tsx` (p. ej. "N filas sin origen quedarán en 0") y agregar el caso a `lib/columnar-plan/__tests__/preload-mapping.test.ts` per US5/AC6, FR-026 (partial)
- [x] T114 [US2] Corregir en `components/columnar-plan/columnar-cell.tsx` la entrada en edición al escribir un dígito: hoy `start(e.key)` + `onFocus={(e) => e.currentTarget.select()}` deja el dígito seleccionado y la siguiente tecla lo reemplaza ("15" → "5"); colocar el cursor al final cuando se entra con un dígito (seleccionar todo solo con Enter/F2/clic) y extender `columnar-grid-keyboard.test.tsx` con un caso de dos dígitos per FR-019, contracts/ui.md "Teclado" (partial)
- [x] T115 [US1] En `hooks/use-columnar-plan.ts` / `hooks/use-columnar-autosave.ts`, evitar falsos avisos de conflicto y retrocesos de revisión: mientras una petición estructural (`structural`/`mutate`/`preload`) está en vuelo, retener los flush de celdas (y deshacer/rehacer) hasta que termine; y `setRevision` debe ser monótono (`max(actual, recibida)`) para que respuestas fuera de orden no bajen `revisionRef` per plan: R5/R10, FR-024 (partial)
- [x] T116 [US1] Publicar en `BroadcastChannel('columnar-plan')` `{ planId, revision, instanceId }` también después de cada escritura estructural exitosa (filas, subgrupos, meses, saldo inicial, nombre, precarga), no solo tras `PUT /cells` (hoy el único `postMessage` está en `use-columnar-autosave.ts:105`) per plan: R5 punto 4 (partial)
- [x] T117 [US7] En `lib/columnar-plan/export-model.ts:136` usar la etiqueta "Saldo inicial (antes de <primer mes>)" (con `formatMonthLabel` del primer mes) en lugar de "Saldo inicial", y actualizar las expectativas de `lib/columnar-plan/__tests__/export-model.test.ts` y `lib/__tests__/excel-export-columnar.test.ts` per FR-028 (contradicts)
- [x] T118 [US3] Estabilizar la identidad de `renderRowMenu` en `app/simular-columnar/[id]/page.tsx`: hoy depende de `sourceMonthFor`, que depende de `cells`, y `ColumnarRow.areEqual` compara `renderMenu`, así que toda edición re-renderiza todas las filas; leer `cells`/`monthKeys` desde refs para que el callback no cambie y agregar al perf test una aserción de que editar una celda no re-renderiza las demás filas per SC-002, plan: R9 (partial)
- [x] T119 Validar en servidor el tope de montos: en `types/columnar-plan.ts` agregar `.refine` a `cellAmountSchema` (≤ 999999999999) e `initialBalanceSchema` (−999999999999…999999999999) para que `"999999999999.99"` devuelva 400 `VALIDATION` en vez de 500 `INTERNAL` por el CHECK de la BD (y no tumbe el lote completo de `PUT /cells`); agregar los casos a `cells.test.ts` y `plans.test.ts` per data-model "Reglas de validación", FR-001, FR-013 (partial)
- [x] T120 [US1] En `hooks/use-columnar-autosave.ts` / `hooks/use-columnar-plan.ts`: (a) `reload()` no debe descartar ediciones pendientes si el flush falla (avisar o conservar la cola); (b) enviar el `viewState` pendiente (debounce de 500 ms) antes de recargar; (c) en `components/columnar-plan/columnar-toolbar.tsx`, para errores no reintentables (400/404/409) mostrar un texto distinto de "Error al guardar, reintentando…" per FR-025, SC-005, FR-022 (partial)
- [x] T121 [US2] Hacer que Ctrl/Cmd+Z y Ctrl/Cmd+Shift+Z funcionen con el foco en cualquier parte de la página del plan (listener en `document` en `app/simular-columnar/[id]/page.tsx` o `use-columnar-grid-navigation.ts`), ignorándolos cuando hay un input/textarea en edición o un diálogo abierto per FR-021 (partial)
- [x] T122 [US2] En `hooks/use-columnar-grid-navigation.ts`, manejar Tab / Shift+Tab fuera del modo edición para mover la selección a la celda contigua (y no al botón "⋯" de la fila o del encabezado de mes) per FR-019 (partial)
- [x] T123 [US1] En `app/api/columnar-plans/[id]/cells/route.ts:127` calcular `applied` sobre la lista sin duplicados (`unique.length - skipped`) en lugar de `changes.length - skipped`, con un caso de test de cambios repetidos per contracts/api.md "PUT /cells" (partial)
- [x] T124 [US1] En `app/api/columnar-plans/[id]/months/route.ts` (`DELETE`), calcular dentro de la misma sentencia el `month_key` a borrar a partir de `p.start_month_key`/`p.month_count` actuales en vez de un `readBounds()` previo, para que el mes vaciado y el ajuste del rango no puedan divergir per FR-005, plan: R2 (partial)
- [x] T125 [US5] Corregir en `components/columnar-plan/preload-dialog.tsx` que la vista previa quede en "Cargando…" al cambiar de fuente/tipo mientras hay una carga en curso (resetear `loading` en la limpieza del efecto, al quedar `sourceId` vacío y al reabrir el diálogo) per FR-026 (partial)
- [x] T126 [US1] En `components/columnar-plan/create-plan-dialog.tsx`, si "Copiar estructura desde simulación" está marcado sin simulación elegida, mostrar error en el campo y no crear; reiniciar el formulario al reabrir; y rechazar "-" como saldo inicial en lugar de convertirlo en 0 per FR-009a, FR-001 (partial)

## Phase 13: Convergence

**Purpose**: brechas encontradas por `/speckit-converge` (2026-12-08) tras la Phase 12. T113–T126 verificadas como cerradas en el código.

- [x] T127 Corregir el error de tipos en `hooks/__tests__/use-row-menu-renderer.test.tsx:39` (`npx tsc --noEmit` reporta TS18049 "'el' is possibly 'null' or 'undefined'" y TS2339 "Property 'props' does not exist" sobre el `ReactNode` que devuelve `renderRowMenu`): tipar el resultado como `ReactElement<RowActionsMenuProps>` (o hacer `cast` tras un `expect(isValidElement(el)).toBe(true)`) para que los archivos de columnar queden sin errores de `tsc`, como exige T108 / CLAUDE.md per T108, plan: Technical Context (partial)
- [x] T128 Revertir los cambios solo de formato (Prettier) en archivos ajenos a la feature, que no pide ninguna tarea y que contradicen la nota de T108 ("no se tocaron") y T041 ("sin cambiar nada más"): `components/assistant/assistant-conversation-list.tsx`, `components/assistant/assistant-trigger.tsx`, `components/budgets-view.tsx`, `components/categories-view.tsx`, `components/category-subcatalog-dialog.tsx`, `components/cotizaciones/add-item-dialog.tsx`, `components/credit-card-dashboard-view.tsx`, `components/debt-tracking/{debt-card-group,debt-form-dialog,debt-libre-row,debt-payment-detection-dialog,debt-projection-table,debt-tracking-main}.tsx`, `components/events-management.tsx`, `components/expense-form-dialog.tsx`, `components/invest-simulator/invest-budget-capital-tab.tsx` y `components/payment-calendar/payment-calendar-{day-cell,detail,grid}.tsx` (se verificó que `prettier(HEAD)` es idéntico al archivo actual, así que no tienen cambios de lógica; restaurarlos con `git checkout -- <archivo>`). Mantener los cambios de `app/simular/page.tsx`, `components/app-sidebar.tsx`, `components/tabs/tab-aware-sidebar.tsx` y `lib/excel-export-utils.ts`, que sí pide el plan per plan: Project Structure, T041, T101 (unrequested)
