# Research: Marcar categoría como "pago completado" en el Dashboard

**Feature**: `002-dashboard-payment-completed` | **Date**: 2026-12-09

No quedaron `NEEDS CLARIFICATION` en el Technical Context: la spec se clarificó en
3 rondas y el resto se resolvió leyendo el código. Cada decisión abajo cita el
código que la motiva.

## R1. Dónde vive el cálculo del KPI

- **Decision**: Extender `calculateCashObligationBalance` en `types/dashboard.ts`
  (no en `lib/`, como dice el resumen del handoff: hoy vive en `types/dashboard.ts:110`)
  con un tercer parámetro opcional `completedCategoryIds?: ReadonlySet<string>`.
  Para una categoría cuyo id está en el set, la obligación es
  `cash_amount + debit_amount`; para el resto, la fórmula actual sin cambios.
- **Rationale**: Es función pura ya cubierta por
  `types/__tests__/dashboard-cash-obligation.test.ts`. El parámetro opcional
  garantiza SC-004 (sin marcas → resultado idéntico) y deja intactos los demás
  consumidores. Pasar un `Set` en vez de mutar `BudgetSummaryItem` permite que el
  estado optimista del cliente alimente el KPI sin reconstruir `budgetSummary`
  (que también usa `ExportBudgetSummaryButton`, fuera de alcance según FR-010).
- **Alternatives considered**: (a) Calcular el KPI en el servidor → rompe FR-006
  (actualización inmediata) y el guardado optimista. (b) Agregar
  `payment_completed` a `BudgetSummaryItem` y leerlo en la función → obliga a
  clonar el array en cada clic y contamina el tipo que usa el export.

## R2. Persistencia

- **Decision**: Nueva tabla `category_payment_completions` con PK compuesta
  `(category_id, period_id)`, FKs `ON DELETE CASCADE` a `categories` y
  `periods`, y `updated_at TIMESTAMPTZ`. Existencia de fila = marcada.
- **Rationale**: Cumple FR-003 literalmente (registro único, borrar = desmarcar,
  cascada). La PK compuesta da la unicidad y el índice de búsqueda por
  `category_id`; se agrega un índice por `period_id` porque la lectura del
  Dashboard filtra por periodo. Sigue el patrón de `budgets`/`expenses`
  (`setup-db`), que ya usa FKs con cascada a ambas tablas.
- **Alternatives considered**: (a) Columna booleana en `budgets` → no existe fila
  para categorías sin presupuesto, y FR-001 exige el checkbox en todas.
  (b) Tabla con columna `completed BOOLEAN` → dos representaciones de "no
  marcada" (fila con false vs. sin fila); la spec pide borrar al desmarcar.

## R3. Migración

- **Decision**: `app/api/migrate-payment-completions/route.ts` con `GET`/`POST`
  (crea, idempotente: `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS`)
  y `DELETE` (rollback), más `scripts/create-payment-completions-migration.sql` y
  `scripts/rollback-payment-completions.sql`.
- **Rationale**: Convención del repo (CLAUDE.md); copia la forma de
  `app/api/migrate-expense-verification/route.ts`.
- **Alternatives considered**: Agregar la tabla a `setup-db` → no se aplica a
  bases existentes.

## R4. Lectura de las marcas en el Dashboard

- **Decision**: En `GET /api/dashboard`, una consulta separada
  `SELECT category_id FROM category_payment_completions WHERE period_id = ${activePeriod.id}`
  y añadir `completedCategoryIds: string[]` a la respuesta (`DashboardData`).
  Si la tabla no existe (código Postgres `42P01`, migración no corrida), se
  devuelve `[]` y se registra una advertencia en vez de romper el Dashboard.
- **Rationale**: No toca las dos consultas CTE existentes (con y sin `fund_id`),
  que están duplicadas; un JOIN obligaría a editar ambas. Tolerar la tabla ausente
  evita que desplegar el código antes de migrar tumbe la vista principal.
  El "total pagado" que usa el KPI ya viene en `cash_amount + debit_amount`
  (incluye pendientes), así que no hace falta otra agregación (Clarificación 2).
- **Alternatives considered**: (a) Endpoint `GET` aparte para las marcas → otra
  petición y otro estado de carga en el Dashboard. (b) `EXISTS(...)` por fila en
  ambas CTE → duplica el cambio y falla entera si falta la tabla.

## R5. Endpoint de escritura (estado deseado, sólo periodo activo)

- **Decision**: `PUT /api/dashboard/payment-completions` con cuerpo
  `{ category_id, period_id, completed }` validado con Zod.
  1. Lee el periodo abierto (`SELECT id FROM periods WHERE is_open = true`).
     Si no hay o `period_id` no coincide → `409` con mensaje en español (FR-009a).
  2. `completed: true` → `INSERT ... ON CONFLICT (category_id, period_id) DO UPDATE SET updated_at = NOW()`.
     Violación de FK (`23503`, categoría inexistente) → `404`.
  3. `completed: false` → `DELETE ... WHERE category_id = ... AND period_id = ...`
     (borrar algo inexistente es éxito).
  4. Responde `200 { category_id, period_id, completed }`.
- **Rationale**: `PUT` con estado deseado es idempotente (FR-011a); cada escritura
  es una sola sentencia, así que la última en llegar gana sin transacciones. El
  cliente envía `period_id` explícito para que una pestaña con un periodo viejo
  sea rechazada en lugar de escribir sobre el periodo nuevo.
- **Alternatives considered**: (a) `POST` toggle → no idempotente, prohibido por
  FR-011a. (b) `POST`/`DELETE` separados → dos rutas para una operación de estado;
  el cliente tendría que elegir verbo según el estado y el contrato queda más
  ancho sin beneficio. (c) Omitir `period_id` y usar siempre el activo → una
  pestaña obsoleta marcaría el periodo equivocado.

## R6. Estado optimista y "último gana" en el cliente

- **Decision**: Hook `hooks/use-payment-completions.ts` que recibe
  `initialIds: string[] | undefined` y `periodId: string | undefined`, y expone
  `{ completedIds: ReadonlySet<string>, setCompleted(categoryId, completed) }`.
  El estado vive en un reductor puro `lib/payment-completion-state.ts`
  (`useReducer`) con los campos de [data-model.md](./data-model.md):
  - `displayed: Set<string>` (estado mostrado, optimista),
  - `confirmed: Map<categoryId, boolean>` (último estado confirmado por el servidor),
  - `latestSeq: Map<categoryId, number>` (seq de la última petición en curso por categoría).
  Las secuencias salen de un único `seqRef` del hook: contador monotónico que
  nunca se reinicia. `setCompleted` toma la siguiente seq, despacha `request` y
  envía el `PUT`. Al responder, si la seq ya no es la de `latestSeq` para esa
  categoría se ignora. Si es la vigente y tuvo éxito, actualiza `confirmed`; si
  falló, revierte la categoría a `confirmed` y muestra `toast` destructivo en
  español. El reductor se prueba sin red ni React.
- **Rationale**: Revertir a "último confirmado" (no a "anterior al clic") es lo
  correcto con clics rápidos: si la petición 1 tuvo éxito y la 2 falla, el estado
  real del servidor es el de la 1. Ignorar respuestas viejas cumple FR-011a.
  `useToast` (`components/ui/use-toast.ts`) es el patrón usado en
  `components/expenses-view.tsx`.
- **Alternatives considered**: (a) Guardar en `BudgetProvider` → el contexto ya
  tiene ~1400 líneas y la marca sólo la usa el Dashboard. (b) AbortController
  para cancelar la petición anterior → no garantiza que el servidor no la
  procese; la secuencia en el cliente sí descarta su respuesta.
  (c) Debounce → retrasa la persistencia y complica el revert.

Re-sincronización: si cambia `periodId` el hook hace un reinicio total
(`resetPeriod`); si sólo cambia `initialIds` (refetch tras `refreshTrigger`, p. ej.
al agregar un gasto rápido) hace `reset`, que conserva el valor optimista de las
categorías con un PUT en curso para no mostrarlas desmarcadas cuando el servidor
las guardó. `initialIds` se compara por contenido (clave ordenada), y la
secuencia es un contador monotónico del hook que nunca se reinicia. No hay sincronización en vivo entre pestañas (Clarificación 8).

## R7. Color de fila y prioridad del verde

- **Decision**: Extraer la cascada de colores de `components/dashboard-view.tsx`
  (~líneas 879–898) a una función pura
  `getCategoryRowStatus(item, isCompleted)` en `lib/dashboard-row-status.ts` que
  devuelve `{ backgroundClass, showPendingIndicator }`. Si `isCompleted`, devuelve
  el mismo verde (`bg-green-100 dark:bg-green-950/50`) antes de evaluar
  morado/blanco/rojo/amarillo, y `showPendingIndicator = pending_amount > 0`.
  Sin marca, la cascada actual se conserva tal cual (FR-008).
- **Rationale**: Permite probar FR-007/FR-007a/FR-008 con Jest sin renderizar la
  tabla de 1200 líneas. Se elimina de paso el `console.log` de depuración de
  "Ayuno"/"Diezmo" que vive dentro de ese bloque sólo si estorba el refactor
  (no es requisito).
- **Alternatives considered**: Condicional inline en el componente → no testeable
  de forma aislada.

## R8. Elementos de UI

- **Checkbox**: `components/ui/checkbox.tsx` (Radix) a la izquierda del nombre en
  la celda "Categoria", con `aria-label` y `title` "Marcar pago completado" /
  "Desmarcar pago completado" (FR-012). `onClick` con `stopPropagation` como el
  botón `PlusCircle` vecino.
- **Indicador de pendientes**: ícono `Clock` de `lucide-react` con `Tooltip`
  (`components/ui/tooltip.tsx`) "Tiene gastos pendientes por {monto}" (FR-007a).
- **Tooltip del KPI**: el `title` de la tarjeta "Disponible Efectivo" pasa a
  "Ingresos − presupuestos en efectivo − gastos en efectivo sin presupuesto. Las
  categorías marcadas como pago completado usan lo realmente pagado (efectivo +
  débito) en vez de su presupuesto. Incluye pendientes, ignora filtros." (FR-011c).
- **Filtro "Solo sin pagos"**: en `sortedBudgetSummary` y
  `filteredBudgetSummary`, la condición pasa a
  `item.total_amount === 0 && !completedIds.has(item.category_id)` (FR-011b).
  Nota: como `filteredBudgetSummary` alimenta totales filtrados, ocultar una
  categoría marcada sin gastos sólo quita su presupuesto de la fila TOTAL mientras
  el filtro esté activo; sus montos gastados ya son 0. Es un efecto de filtrado,
  permitido por FR-010.
- **KPI**: `calculateCashObligationBalance(totalIncome, budgetSummary, completedIds)`
  sigue usando `budgetSummary` completo (ignora exclusiones y filtros).

## R9. Pruebas

- **Decision**: Jest, en los directorios `__tests__` existentes:
  - `types/__tests__/dashboard-cash-obligation.test.ts`: casos nuevos de marca
    (bajo presupuesto, sobregasto, sin pagos → 0, sin presupuesto → sin cambio,
    set vacío/ausente → idéntico, SC-001 `P − R`).
  - `lib/__tests__/dashboard-row-status.test.ts`: prioridad del verde, indicador
    de pendientes, cascada original sin marca.
  - `lib/__tests__/payment-completion-state.test.ts`: optimista, éxito, fallo
    con revert al confirmado, respuesta vieja ignorada.
  - `app/api/dashboard/payment-completions/__tests__/route.test.ts`: mock de
    `sql` como en `app/api/migrate-expense-source-funds/__tests__/route.test.ts`;
    400 por cuerpo inválido, 409 periodo no activo / sin periodo, 404 FK,
    marcar (upsert) idempotente, desmarcar idempotente.
- **Rationale**: Coverage se recolecta de `lib/`, `components/`, `context/`; las
  rutas del API ya tienen precedente de tests con `sql` mockeado.
