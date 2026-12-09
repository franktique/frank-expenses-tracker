---

description: "Task list for Marcar categoría como pago completado en el Dashboard"
---

# Tasks: Marcar categoría como "pago completado" en el Dashboard

**Input**: Design documents from `/specs/002-dashboard-payment-completed/`

**Prerequisites**: plan.md, spec.md, research.md (R1–R9), data-model.md, contracts/api.md, quickstart.md

**Tests**: Incluidos (Jest + React Testing Library), solicitados explícitamente. Escribir cada test primero y verificar que falla antes de implementar. Excepción: los tests de integración RTL del componente (T021, T029) se escriben después del cableado que ejercitan, porque necesitan el componente montado con el checkbox; la lógica que cubren ya está probada antes por T011/T014/T016/T024.

**Organization**: Tareas agrupadas por fase y por historia de usuario. Cada fase tiene ≤15 tareas para poder delegarse por separado.

## Format: `- [ ] [ID] [P?] [Story?] Description`

- **[P]**: se puede ejecutar en paralelo (archivos distintos, sin dependencias pendientes)
- **[Story]**: US1 (KPI corregido, P1), US2 (color verde, P1), US3 (marcas por periodo, P2)

## Convenciones del repositorio (aplican a todas las tareas)

- Pnpm; alias `@/*` = raíz. UI y mensajes de error en **español**; identificadores en inglés.
- Prettier: comillas simples, `;`, 80 columnas, trailing commas es5. El formato es error de ESLint.
- Acceso a BD sólo con `sql` de `@/lib/db`; sin fragmentos SQL compuestos.
- Tests en `__tests__/` junto al código.
- El validador final de cada fase es `npx tsc --noEmit` + tests de la fase (el build ignora errores de TS/ESLint).

---

## Phase 1: Setup — Esquema, migración y tipos

**Purpose**: Tabla `category_payment_completions` y tipos compartidos.

- [ ] T001 [P] Crear `scripts/create-payment-completions-migration.sql`: `CREATE TABLE IF NOT EXISTS category_payment_completions` con columnas `category_id UUID NOT NULL REFERENCES categories(id) ON DELETE CASCADE`, `period_id UUID NOT NULL REFERENCES periods(id) ON DELETE CASCADE`, `created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`, `PRIMARY KEY (category_id, period_id)`; más `CREATE INDEX IF NOT EXISTS idx_category_payment_completions_period ON category_payment_completions (period_id)`
- [ ] T002 [P] Crear `scripts/rollback-payment-completions.sql` con `DROP TABLE IF EXISTS category_payment_completions`
- [ ] T003 Crear `app/api/migrate-payment-completions/route.ts` copiando la forma de `app/api/migrate-expense-verification/route.ts`: `GET` y `POST` ejecutan `CREATE TABLE IF NOT EXISTS` + índice (mismo SQL que T001, vía `sql`) y responden `{ success: true, message, created: <bool> }` (`created` false si la tabla ya existía; comprobarlo antes del `CREATE` con `SELECT 1 FROM information_schema.tables WHERE table_name = 'category_payment_completions'`, como el chequeo previo de esa ruta); `DELETE` hace `DROP TABLE IF EXISTS` y responde `{ success: true, dropped: true }`; error → 500 `{ success: false, message: 'Migration failed: …' }` (depende de T001, T002)
- [ ] T004 [P] Crear `types/payment-completions.ts`: `PaymentCompletionRequestSchema` (Zod) = `{ category_id: z.string().uuid(), period_id: z.string().uuid(), completed: z.boolean() }`; tipos `PaymentCompletionRequest` y `PaymentCompletionResponse = { category_id: string; period_id: string; completed: boolean }`
- [ ] T005 [P] En `types/dashboard.ts` añadir `completedCategoryIds: string[]` a la interfaz `DashboardData` (ids de categorías marcadas en el periodo activo; `[]` si la tabla no existe). No modificar `BudgetSummaryItem`
- [ ] T006 Correr `npx tsc --noEmit`; corregir cualquier consumidor de `DashboardData` que rompa por el campo nuevo (p. ej. inicializadores en `components/dashboard-view.tsx` y mocks en tests existentes) (depende de T005)

**Checkpoint**: tabla, migración y tipos listos.

---

## Phase 2: Foundational — API y estado cliente (bloquea US1–US3)

**Purpose**: Persistir y leer marcas, y mantener el estado optimista "último gana".

**⚠️ CRITICAL**: Ninguna historia puede cablearse en la UI sin esta fase.

- [ ] T007 [P] Test `app/api/dashboard/payment-completions/__tests__/route.test.ts` (mock de `@/lib/db` como en `app/api/migrate-expense-source-funds/__tests__/route.test.ts`): 400 JSON inválido; 400 `completed: "si"` o UUID inválido (`{ error: 'Datos inválidos', details }`); 409 sin periodo abierto; 409 `period_id` ≠ periodo abierto (`'Sólo se puede marcar el pago completado en el periodo activo'`); 404 al marcar con error FK `23503` (`'La categoría no existe'`); 200 marcar (upsert) y repetir → 200 mismo body; 200 desmarcar, también cuando no había fila; 500 ante error inesperado (`'No se pudo guardar el pago completado'`)
- [ ] T008 Implementar `app/api/dashboard/payment-completions/route.ts` con `export async function PUT`: parsear JSON (400 si falla) y validar con `PaymentCompletionRequestSchema` (400); `SELECT id FROM periods WHERE is_open = true`; sin periodo o id distinto → 409; `completed: true` → `INSERT INTO category_payment_completions (category_id, period_id) VALUES (…) ON CONFLICT (category_id, period_id) DO UPDATE SET updated_at = NOW()` (error `23503` → 404); `completed: false` → `DELETE … WHERE category_id = … AND period_id = …` (sin filas = éxito); responder `200 { category_id, period_id, completed }`. Una sentencia por escritura, sin transacción. Hacer pasar T007 (depende de T004, T007)
- [ ] T009 En `app/api/dashboard/route.ts` agregar tras resolver `activePeriod` una consulta separada `SELECT category_id FROM category_payment_completions WHERE period_id = ${activePeriod.id}` y devolver `completedCategoryIds: string[]` en la respuesta; en la respuesta temprana sin periodo activo (`app/api/dashboard/route.ts:15-23`) añadir `completedCategoryIds: []`. Capturar error con `code === '42P01'` → `[]` + `console.warn`, nunca 500. No tocar las dos CTE existentes. Hacer pasar T010 (depende de T005, T010)
- [ ] T010 [P] Test nuevo `app/api/dashboard/__tests__/completed-category-ids.test.ts` (hoy no existe test de esta ruta; mock secuencial de `sql` con `mockResolvedValueOnce` por consulta): devuelve ids de la tabla; la consulta de marcas recibe `activePeriod.id` como valor interpolado; `[]` sin periodo activo; `[]` y sin 500 cuando `sql` lanza `{ code: '42P01' }` en la consulta de marcas; el resto de la respuesta no cambia. Escribir antes de T009 y verificar que falla (depende de T005)
- [ ] T011 [P] Test `lib/__tests__/payment-completion-state.test.ts` para el reductor puro: `resetPeriod(ids)` vacía todo e inicializa `displayed`/`confirmed`; `request` actualiza `displayed` y `latestSeq` de esa categoría; `success` con seq vigente actualiza `confirmed` y borra la entrada de `latestSeq`; `success` con seq vieja (o sin entrada en `latestSeq`) se ignora; `failure` con seq vigente devuelve `displayed` de esa categoría a `confirmed` y borra la entrada de `latestSeq`; `failure` con seq vieja se ignora; `reset(ids)` (mismo periodo) toma `confirmed` del servidor para todas las categorías y `displayed` del servidor salvo en categorías con entrada en `latestSeq` (petición en curso), que conservan `displayed` y `latestSeq`; refetch durante un PUT en curso + éxito posterior → queda marcada; refetch durante un PUT en curso + fallo posterior → `displayed` vuelve al `confirmed` traído por el refetch; secuencia 1 éxito + 2 fallo → queda en el estado confirmado por 1; categorías independientes entre sí
- [ ] T012 Implementar `lib/payment-completion-state.ts`: reductor/funciones puras con estado `{ displayed: Set<string>, confirmed: Map<string, boolean>, latestSeq: Map<string, number> }` y eventos `request(categoryId, completed, seq)`, `success(categoryId, completed, seq)`, `failure(categoryId, seq)`, `reset(ids)` (mismo periodo, conserva peticiones en curso) y `resetPeriod(ids)` (reinicio total) según data-model.md. Tener entrada en `latestSeq` significa "petición en curso": `success`/`failure` vigentes la borran. Sin React ni red. Hacer pasar T011 (depende de T011)
- [ ] T013 Crear `hooks/use-payment-completions.ts` (`'use client'`): firma `usePaymentCompletions(initialIds: string[] | undefined, periodId: string | undefined)` → `{ completedIds: ReadonlySet<string>, setCompleted(categoryId, completed): void }`; usa el reductor de T012 (`useReducer`) y un `seqRef` contador monotónico único para todo el hook que NUNCA se reinicia (evita que una respuesta vieja coincida con una seq nueva tras cambiar de periodo); `setCompleted` aplica `request` y hace `fetch('/api/dashboard/payment-completions', { method: 'PUT', headers JSON, body { category_id, period_id, completed } })`; no-ok o excepción → `failure` + `toast` destructivo (`useToast` de `@/components/ui/use-toast`) título `"No se pudo guardar el pago completado"` con el `error` del servidor como descripción (si la red falla o el cuerpo no trae `error`, descripción `"Revisa tu conexión e inténtalo de nuevo"`); despacha `reset` cuando cambia `initialIds` en el mismo periodo y `resetPeriod` cuando cambia `periodId`; `initialIds` se compara por contenido con una clave estable (ids ordenados + `join`), nunca por referencia, para no entrar en bucles de render (`undefined` equivale a `[]`); si `periodId` es undefined no envía y no cambia nada. Hacer pasar T014 (depende de T012, T014)
- [ ] T014 [P] Test `hooks/__tests__/use-payment-completions.test.ts` con `renderHook` y `fetch` mockeado: marcar es optimista antes de resolver el fetch; envía el body con el estado deseado y `period_id`; fallo (`ok: false` y rechazo de red) revierte y llama `toast` con variante destructiva; dos clics rápidos con la primera respuesta tardía → gana el último estado; cambiar `periodId` reinicia el estado; cambiar `initialIds` en el mismo periodo con un PUT en curso conserva el valor optimista de esa categoría y, al resolver con éxito, queda marcada; re-render con un `initialIds` nuevo de mismo contenido no reinicia. Escribir antes de T013 y verificar que falla (depende de T012)
- [ ] T015 Correr `pnpm test app/api/dashboard lib/__tests__/payment-completion-state.test.ts hooks/__tests__/use-payment-completions.test.ts`, `npx tsc --noEmit` y `pnpm lint`; todo en verde

**Checkpoint**: API, lectura y hook listos; las historias pueden cablearse.

---

## Phase 3: User Story 1 — KPI "Disponible Efectivo" corregido (Priority: P1) 🎯 MVP

**Goal**: Marcar una categoría hace que el KPI use lo realmente pagado (efectivo + débito) en vez del presupuesto, al instante y de forma persistente.

**Independent Test**: Categoría con presupuesto efectivo/débito 500.000 y 430.000 pagados; marcar → Disponible Efectivo +70.000 y Obligaciones −70.000; desmarcar → vuelve; recargar → sigue marcada.

### Tests for User Story 1 ⚠️ (escribir primero, deben fallar)

- [ ] T016 [US1] Ampliar `types/__tests__/dashboard-cash-obligation.test.ts` con casos de marca: categoría marcada bajo presupuesto (P=500.000, R=430.000 → obligación 430.000, balance sube P−R, SC-001); sobregasto marcado (R>P → usa R); marcada con presupuesto y sin pagos → obligación 0; marcada sin presupuesto efectivo/débito (P=0) → KPI sin cambio; id marcado ausente en `budgetSummary` → ignorado; set vacío y tercer argumento omitido → resultado idéntico al actual (SC-004); marca sobre categoría con pendientes usa `cash_amount + debit_amount`

### Implementation for User Story 1

- [ ] T017 [US1] En `types/dashboard.ts` extender `calculateCashObligationBalance(totalIncome, budgetSummary, completedCategoryIds?: ReadonlySet<string>)`: obligación por ítem = `completedCategoryIds?.has(item.category_id) ? cash_amount + debit_amount : cash_debit_budget > 0 ? cash_debit_budget : cash_amount + debit_amount`; suma sobre `budgetSummary` completo (sin filtros); `balance = totalIncome − obligations`. Hacer pasar T016 (depende de T016)
- [ ] T018 [US1] En `components/dashboard-view.tsx` instanciar `const { completedIds, setCompleted } = usePaymentCompletions(dashboardData?.completedCategoryIds, dashboardData?.activePeriod?.id)` justo después del estado `showOnlyUnpaid` (≈línea 110), antes de los `useMemo` `sortedBudgetSummary`/`filteredBudgetSummary` y de cualquier return temprano (líneas 290–426), porque es un hook. Usar `dashboardData` (no hay `data` en el ámbito del componente) y no tocar `BudgetProvider` ni el layout. Pasar `completedIds` como tercer argumento de `calculateCashObligationBalance` en el KPI "Disponible Efectivo", usando `budgetSummary` completo (depende de T013, T017)
- [ ] T019 [US1] En `components/dashboard-view.tsx` agregar, a la izquierda del nombre en la celda "Categoria" de cada fila (todas las categorías), un `Checkbox` de `@/components/ui/checkbox` con `checked={completedIds.has(item.category_id)}`, `onCheckedChange={(v) => setCompleted(item.category_id, v === true)}`, `aria-label` y `title` "Marcar pago completado" / "Desmarcar pago completado" (FR-012) según estado, y `onClick={(e) => e.stopPropagation()}` como el botón `PlusCircle` vecino; deshabilitado si no hay `activePeriod` (depende de T018)
- [ ] T020 [US1] En `components/dashboard-view.tsx` actualizar el `title` de la tarjeta "Disponible Efectivo" a: "Ingresos − presupuestos en efectivo − gastos en efectivo sin presupuesto. Las categorías marcadas como pago completado usan lo realmente pagado (efectivo + débito) en vez de su presupuesto. Incluye pendientes, ignora filtros."; la línea "Obligaciones: X" debe mostrar el valor ya ajustado, sin texto extra (FR-011c) (depende de T018)
- [ ] T021 [P] [US1] Test `components/__tests__/dashboard-payment-completion.test.tsx` (RTL; copiar los mocks de `components/__tests__/dashboard-responsive.test.tsx`: `@/lib/auth-context` (`useAuth`), `@/context/budget-context` (`useBudget`), `next/navigation` y `../dashboard-charts`, más `fetch` para `GET /api/dashboard` y el `PUT`): cada fila renderiza un checkbox con aria-label "Marcar pago completado"; marcar cambia el valor de "Obligaciones" y de "Disponible Efectivo" de inmediato (500.000 → 430.000); desmarcar restaura; fallo del PUT revierte checkbox y KPI y muestra el toast de error; si el montaje del componente completo es inviable, documentar el motivo y cubrir con test del hook (T014) más la validación manual del quickstart §4 escenarios 1–3 (depende de T019, T020)
- [ ] T022 [US1] Correr `pnpm test types/__tests__/dashboard-cash-obligation.test.ts components/__tests__/dashboard-payment-completion.test.tsx`, `npx tsc --noEmit`, `pnpm lint`

**Checkpoint**: US1 funcional y comprobable por sí sola (MVP).

---

## Phase 4: User Story 2 — Indicación verde de categoría completada (Priority: P1)

**Goal**: Una categoría marcada se ve en verde (prioridad sobre morado/blanco/rojo/amarillo), con ícono si tiene pendientes, y el filtro "Solo sin pagos" la oculta.

**Independent Test**: Marcar una categoría pagada por debajo del presupuesto (sin color) → verde; desmarcar → recupera su color original.

### Tests for User Story 2 ⚠️ (escribir primero)

- [ ] T023 [US2] Antes de refactorizar, leer la cascada de colores de la celda de nombre en `components/dashboard-view.tsx` (~líneas 879–898) y anotar cada condición y umbral exactos (rojo si `remaining < 0 && |remaining| >= expected_amount * 0.3`, amarillo si `|remaining| > expected_amount * 0.1` — ojo `>=` vs `>`; morado por `pending_amount`, blanco sin gastos, verde pagado completo, rojo/amarillo sobregasto) como referencia exacta para T024–T025
- [ ] T024 [P] [US2] Test `lib/__tests__/dashboard-row-status.test.ts` para `getCategoryRowStatus(item, isCompleted)`: sin marca reproduce cada rama actual de la cascada (una prueba por color y por umbral frontera, preservando condiciones exactas); con marca devuelve siempre `bg-green-100 dark:bg-green-950/50` aunque el ítem sea morado, blanco, rojo o amarillo; `showPendingIndicator` es `true` sólo si marcada y `pending_amount > 0`; sin marca `showPendingIndicator` es `false` (depende de T023)

### Implementation for User Story 2

- [ ] T025 [US2] Crear `lib/dashboard-row-status.ts` con `getCategoryRowStatus(item: BudgetSummaryItem, isCompleted: boolean): { backgroundClass: string; showPendingIndicator: boolean }` moviendo la cascada actual tal cual y evaluando `isCompleted` primero (verde). Hacer pasar T024 (depende de T024)
- [ ] T026 [US2] En `components/dashboard-view.tsx` reemplazar la cascada inline por `getCategoryRowStatus(item, completedIds.has(item.category_id))`, conservando el `className` resultante; quitar el `console.log` de depuración de "Ayuno"/"Diezmo" sólo si estorba el refactor (depende de T019, T025)
- [ ] T027 [US2] En `components/dashboard-view.tsx` mostrar, cuando `showPendingIndicator`, un ícono `Clock` de `lucide-react` junto al nombre con `Tooltip` de `@/components/ui/tooltip` envuelto en su propio `TooltipProvider` (como `components/payment-method-badges.tsx`, para no depender del provider del sidebar ni romper los tests RTL) y texto "Tiene gastos pendientes por {monto}" usando el formateador de moneda ya usado en el archivo (depende de T026)
- [ ] T028 [US2] En `components/dashboard-view.tsx` actualizar el filtro "Solo sin pagos" en `sortedBudgetSummary` y `filteredBudgetSummary` a `item.total_amount === 0 && !completedIds.has(item.category_id)` (FR-011b) y agregar `completedIds` a las dependencias de ambos `useMemo`; verificar que el KPI "Disponible Efectivo" sigue usando `budgetSummary` completo (depende de T018)
- [ ] T029 [P] [US2] Ampliar `components/__tests__/dashboard-payment-completion.test.tsx`: marcar una fila sin color la pinta con la clase verde y desmarcar restaura la clase previa; fila marcada con pendientes muestra el ícono con tooltip; con "Solo sin pagos" activo, una categoría marcada sin gastos se oculta y reaparece al desmarcar (mismo criterio de fallback que T021) (depende de T027, T028)
- [ ] T030 [US2] Correr `pnpm test lib/__tests__/dashboard-row-status.test.ts components/__tests__/dashboard-payment-completion.test.tsx`, `npx tsc --noEmit`, `pnpm lint`

**Checkpoint**: US1 y US2 funcionan juntas.

---

## Phase 5: User Story 3 — Marcas independientes por periodo (Priority: P2)

**Goal**: La marca aplica sólo al periodo activo en que se hizo; otros periodos empiezan sin marcar y conservan las suyas.

**Independent Test**: Marcar en el periodo A, activar B → desmarcada y KPI con presupuesto; reactivar A → marcada.

- [ ] T031 [US3] Verificar en `hooks/use-payment-completions.ts` que cambiar `periodId` despacha `resetPeriod` (vacía `displayed`/`confirmed`/`latestSeq`) y que una respuesta tardía de un PUT del periodo anterior no modifica el estado del nuevo (se descarta porque su seq ya no está en `latestSeq` y `seqRef` es monotónico); corregir si falta
- [ ] T032 [P] [US3] Ampliar `hooks/__tests__/use-payment-completions.test.ts`: tras cambiar `periodId` con `initialIds` distintos, `completedIds` refleja sólo los del nuevo periodo; una respuesta pendiente del periodo anterior se ignora (depende de T031)
- [ ] T033 [P] [US3] Ampliar `app/api/dashboard/payment-completions/__tests__/route.test.ts`: marcar con `period_id` de un periodo no activo → 409 y no se ejecuta INSERT/DELETE; desmarcar en periodo no activo → 409 (marcas de otros periodos intactas)
- [ ] T034 [US3] Revisar en `app/api/dashboard/route.ts` que la consulta de marcas filtra únicamente por `activePeriod.id` (no devuelve marcas de otros periodos); confirmarlo con el test de T010 que comprueba que la consulta de marcas recibe `activePeriod.id` como parámetro (con `sql` mockeado no se puede probar el filtrado real; la validación real es quickstart §4 escenario 11) (depende de T009, T010)
- [ ] T035 [US3] Correr `pnpm test app/api/dashboard hooks/__tests__/use-payment-completions.test.ts`, `npx tsc --noEmit`, `pnpm lint`

**Checkpoint**: las tres historias funcionan de forma independiente.

---

## Phase 6: Polish & validación final

**Purpose**: Verificación transversal; sin cambios de comportamiento nuevos.

- [ ] T036 [P] Correr `pnpm format` y luego `pnpm lint`; dejar el repo sin errores de Prettier/ESLint
- [ ] T037 [P] Correr `npx tsc --noEmit` y `pnpm test` completo; confirmar que no hay regresiones en tests existentes (en especial `types/__tests__/dashboard-cash-obligation.test.ts`)
- [ ] T038 Confirmar SC-004/FR-010: con todas las marcas vacías el KPI es idéntico al previo y los demás KPIs, totales y `ExportBudgetSummaryButton` no cambian (revisar el diff de `components/dashboard-view.tsx`: ningún otro cálculo usa `completedIds`, salvo color, indicador y filtro)
- [ ] T039 Documentar la feature en `docs/feat-dashboard-payment-completed.md` (resumen, tabla, endpoints, nota: ejecutar `POST /api/migrate-payment-completions` antes de usar la marca; el PUT devuelve 500 hasta migrar) y enlazar `quickstart.md`
- [ ] T040 Ejecutar manualmente quickstart.md §2–§4 (migración, curl del API y los 14 escenarios del navegador, contraseña `123`) y anotar resultados en el PR; ejecutar §5 sólo para probar rollback en local

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (T001–T006)**: sin dependencias.
- **Phase 2 (T007–T015)**: depende de Phase 1 (T004, T005); BLOQUEA las historias.
- **Phase 3 US1 (T016–T022)**: depende de Phase 2. MVP.
- **Phase 4 US2 (T023–T030)**: depende de Phase 2; T026 requiere el checkbox de T019 (US1) porque ambos editan la misma celda → ejecutar después de US1.
- **Phase 5 US3 (T031–T035)**: depende de Phase 2; independiente de US1/US2 en lógica.
- **Phase 6 (T036–T040)**: depende de todas las historias deseadas.

### Within Each Story

Tests primero (deben fallar) → lógica pura → cableado en UI. `components/dashboard-view.tsx` lo editan T018–T020, T026–T028: secuenciales, sin [P].

### Parallel Opportunities

- Phase 1: T001, T002, T004, T005 en paralelo.
- Phase 2: T007, T010, T011 en paralelo (tests); luego T008, T009 y T012 en paralelo; luego T014 (test del hook) y T013.
- Phase 3/4: T016 y T024 (+ T023) en paralelo con tareas de US1 que no tocan `dashboard-view.tsx`.
- Phase 5: T032 y T033 en paralelo.

### Delegación por fases

Phase 1 (6) → Phase 2 (9) → Phase 3 (7) → Phase 4 (8) → Phase 5 (5) → Phase 6 (5). Cada fase termina con una tarea de validación (tsc + tests + lint), salvo Phase 1 (T006).

---

## Implementation Strategy

### MVP First

1. Phase 1 + Phase 2.
2. Phase 3 (US1): KPI corregido y persistente → validar con quickstart §4 escenarios 1–4, 13–14.
3. Phase 4 (US2): color verde, ícono y filtro.
4. Phase 5 (US3): blindaje por periodo.
5. Phase 6: pulido y validación.

### Riesgos (del plan)

- Migración no corrida: el GET tolera `42P01`; el PUT da 500 hasta migrar.
- Refactor de color: preservar exactamente las condiciones actuales; T023/T024 fijan el comportamiento antes de mover código.

## Notes

- No se ejecutan commits desde estas tareas salvo que el usuario lo pida.
- Mensajes y textos de UI en español, tal cual aparecen en contracts/api.md.
