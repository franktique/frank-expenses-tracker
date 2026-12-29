# Tasks: Gastos por día de la semana y calendario del mes

**Input**: [spec.md](./spec.md), [plan.md](./plan.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: obligatorias (constitución II). Cada tarea de código incluye las suyas.

**Organización**: se delega por bloques, no por historia: **base** (en serie) → **frentes** A, B, C y D (en paralelo) → **integración** (en serie) → **verificación** (no la hace Jarvis). La etiqueta `[US#]` dice a qué historia sirve cada tarea de frente.

## Formato: `[ID] [P?] [Story?] Descripción con archivos`

- `[P]`: se puede hacer a la vez que otras tareas `[P]` de su mismo frente. Los frentes entre sí siempre corren en paralelo.
- **Condicionada a P1**: no se hace hasta que el usuario apruebe `@playwright/test` y `@axe-core/playwright`.

## Reglas para todas las tareas

- Cada tarea corre **solo** las pruebas, el lint (`pnpm exec eslint <archivos>`), el formato (`pnpm exec prettier --check <archivos>`) y los tipos (`pnpm exec tsc --noEmit --incremental false | grep <rutas>`) de sus archivos. Nada de `pnpm check`, `pnpm test` sin filtro, `pnpm format` ni `lint:fix`.
- Sin `git add`, `commit`, `stash` ni `checkout`. `pnpm install` solo en T001.
- Los títulos de prueba y los comentarios de código no llevan IDs de requisitos, de historias ni de tareas.
- Identificadores en inglés; texto visible en español. Sin dependencias ni scripts nuevos.
- Se compara la respuesta completa con `toEqual`; los errores, con estado, `errorCode`, `message` y `errorDetails`. Sin `test.skip`.
- Las pruebas de rutas y de servidor usan el bloque `/** @jest-environment node */` al inicio del archivo (Jest ignora la forma `//`) y `sql` simulado. Las de interfaz usan los dobles de T009.
- Solo T002, T003, T014 (base), T037 y T038 (cierre de la primera historia P1), T039–T041 (condicionadas a P1) y la verificación usan base de datos, aplicación arrancada o navegador reales.
- En un frente: si hace falta cambiar algo de la base o de otro frente, se detiene y se pide. B, C y D no se importan entre sí ni importan código de A.

---

# Bloque 1: Base (en serie, un solo agente)

## Phase 1: Setup

- [X] T001 Instalar con `pnpm install --frozen-lockfile`. Comprobable: termina sin error y `git status --short` no muestra cambios en `package.json` ni en `pnpm-lock.yaml`
- [X] T002 Montar la base de datos local fuera del repositorio, en `~/orca/evidence/006-weekday-expenses/local-db/`: PostgreSQL en un contenedor propio (nombre y puerto propios, **no** 5432) más un puente HTTP compatible con el driver `@neondatabase/serverless`, con el redireccionamiento hecho al arrancar Node, sin tocar `lib/db.ts` ni otro código del repositorio. Dos bases: una para pruebas y smoke y otra para la medición. No tocar los contenedores `feature-nuc-*`. El mecanismo debe valer para `pnpm dev`, `pnpm build`, `pnpm start` y Jest con `jest.integration.config.js`. Escribir `local-db/README.md` con los comandos de arranque, parada, borrado y las variables de entorno (lo usan los bots de puerta, smoke e interfaz). Crear `.env.local` (ignorado por git) con `TEST_DATABASE_URL`, `PERF_DATABASE_URL` (base de medición), `SESSION_SECRET`, `FRANK_PWD=123` y `DATABASE_URL_NEW` vacía o distinta de la de pruebas. Comprobable: una consulta con el driver devuelve un `DECIMAL` y un `DATE` igual que Neon (texto y fecha sin correr el día), y parar y arrancar con el README funciona
- [X] T003 Preparar el esquema desde una base **vacía** siguiendo [quickstart.md](./quickstart.md) §1 (el script `scripts/create-category-fund-relationships-migration.sql` se ejecuta con `psql` en el contenedor). Comprobable: con la aplicación arrancada, los comandos de quickstart §2 crean periodos, categoría, gastos y transferencia sin error en la base de pruebas; al terminar, aplicar la misma secuencia de esquema, sin datos, a la de medición. Anotar la secuencia confirmada en `~/orca/evidence/006-weekday-expenses/local-db/README.md` y corregir quickstart §1 en `specs/006-weekday-expenses/quickstart.md` si difiere. Detener `pnpm dev` al terminar

## Phase 2: Foundational (bloquea los frentes)

- [X] T004 Crear `types/weekday-expenses.ts` exactamente como en [contracts/modules.md](./contracts/modules.md) (`month` de 0 a 11). Comprobable: sin errores de tipos ni de lint
- [X] T005 Crear `lib/weekday-expenses/money.ts` y `lib/weekday-expenses/__tests__/money.test.ts`: `divideRoundHalfUp` con `BigInt()` (mitad hacia +∞: −0,50 → 0), `centsToPesos` = `floor((c + 50) / 100)`, `averagePesos` (una sola división redondeada; `null` con 0 ocurrencias), `formatPesos`, `formatCompactPesos` (un decimal como máximo; "850 k", "1,2 M"; 999 950 → "1 M"; tras `M`, `MM`), `formatShare` (entero; `<1 %` y `>99 %`)
- [X] T006 Crear `lib/weekday-expenses/dates.ts` y `lib/weekday-expenses/__tests__/dates.test.ts`: `colombiaToday(now)`, `periodMonthKey` (mes 0 y 11), `weekdayOf` (1 = lunes, con `Date.UTC`), `daysOfMonth`, `addMonths`, `formatMonth`, `formatLongDate`, `capitalizeFirst`, `WEEKDAY_NAMES`, `WEEKDAY_PLURALS`. Casos: febrero bisiesto, cambio de año, hoy cerca de medianoche en Colombia, mismo resultado con otra zona horaria del dispositivo
- [X] T007 Crear `lib/weekday-expenses/highlight.ts` y `lib/weekday-expenses/__tests__/highlight.test.ts`: `highlightedIndexes` (todos los máximos en pesos si son > 0; `null` no compite) y `joinNames`. Casos: 100,40 y 100,49 empatan ya convertidos a pesos; todos en cero o negativos no destaca ninguno
- [X] T008 Crear `lib/weekday-expenses/api-client.ts` y `lib/weekday-expenses/__tests__/api-client.test.ts`: `summaryUrl`, `calendarUrl`, `itemsUrl(request, offset)` según [contracts/api.md](./contracts/api.md), sin parámetros que no correspondan al `scope` o a la medida (`asOf` solo en `average`)
- [X] T009 Crear los dobles de prueba `lib/weekday-expenses/__tests__/fixtures.ts` (periodos de dos años, `SummaryResponse`, `CalendarResponse`, `ItemsResponse` de 250 gastos en páginas de 100, con empates, avisos, fecha futura y monto negativo, todos tipados contra `types/weekday-expenses.ts`) y `lib/weekday-expenses/__tests__/fetch-double.ts` (respuestas por URL, en el orden que el test decida, con error y aborto), con los nombres de [contracts/modules.md](./contracts/modules.md). No llevan `.test.` en el nombre. Comprobable: sin errores de tipos
- [X] T010 Crear `lib/weekday-expenses/notices.ts` y `lib/weekday-expenses/__tests__/notices.test.ts`: las cinco funciones de [contracts/modules.md](./contracts/modules.md): los cuatro avisos de [contracts/ui.md](./contracts/ui.md) y la línea del desglose, con singular y plural y monto en pesos; con cantidad 0 devuelven `null`. Va en la base porque B y C comparten textos
- [X] T011 Crear `hooks/use-latest-fetch.ts` y `hooks/__tests__/use-latest-fetch.test.ts`: estados `idle` (url `null`), `loading`, `error` con `retry`, `success`; aborta la petición anterior, solo pinta la respuesta cuya clave coincide con la actual y no expone datos anteriores al cargar
- [X] T012 Crear `components/weekday-expenses/shared/notices-block.tsx`, `components/weekday-expenses/shared/load-state.tsx` y `components/weekday-expenses/shared/__tests__/shared.test.tsx`: sin avisos no existe; uno se lee completo; dos o más, "N avisos" plegado (`Collapsible`) que se despliega. Carga: esqueleto y `role="status"` "Cargando gastos…"; error: `role="alert"`, "No se pudieron cargar los gastos" y "Reintentar"
- [X] T013 Registrar la función: opción "Gastos por día de la semana" (`/dashboard/weekday-expenses`) tras "Gastos por Periodo" en `components/app-sidebar.tsx`, la misma línea en `menuItems` de `components/tabs/tab-aware-sidebar.tsx` y su entrada en `routeConfig` de `utils/tab-utils.ts`. Comprobable: lint y tipos limpios; la prueba de comportamiento está en T033. La ruta no existe hasta T034
- [X] T014 Añadir `app/api/dashboard/weekday-expenses` a `test:integration` en `package.json` y `scripts/check.mjs`, y `tests/integration/weekday-expenses` a `roots` en `jest.integration.config.js`; crear la **prueba real mínima** `tests/integration/weekday-expenses/database.int.test.ts` y su `tests/integration/weekday-expenses/helpers.ts`: crear periodo, categoría y gastos **por las rutas** (año al azar entre 2100 y 2899, sin periodos ni gastos previos), leer con `sql` que `to_char(date,'YYYY-MM-DD')` y `(SUM(amount)*100)::bigint::text` dan los valores exactos, y limpiar. Correr solo `pnpm exec jest -c jest.integration.config.js tests/integration/weekday-expenses`

**Checkpoint de base**: pruebas de T005–T012 y T014 en verde y sus archivos sin errores de lint ni de tipos. Se abren los cuatro frentes.

---

# Bloque 2: Frentes (en paralelo)

## Phase 3: Frente A — Servidor

**Pruebas del frente**: `pnpm exec jest lib/weekday-expenses/server app/api/dashboard/weekday-expenses`

- [X] T015 [P] [US1] Frente A: errores y validación en `lib/weekday-expenses/server/api-errors.ts`, `lib/weekday-expenses/server/params.ts` y `lib/weekday-expenses/server/__tests__/params.test.ts`, según [contracts/api.md](./contracts/api.md): 400 `VALIDATION_ERROR` "Los parámetros de la consulta no son válidos" con `fields[{path,code,message}]` (`REQUIRED`, `INVALID_FORMAT`, `TOO_MANY`, `NOT_ALLOWED`, con los textos del contrato); 500 `INTERNAL_ERROR` "No se pudieron cargar los gastos" con `{}` y el error original solo al registro. `periodIds` de 1 a 240 UUID sin repetidos; `month` 01–12 y año 2000–9998; `scope` `weekday`|`date`; `weekday` 1–7; `measure` `total`|`average`; `asOf` obligatorio con `average`; `offset` múltiplo de 100, inicial 0
- [X] T016 [US1] Frente A: consultas en `lib/weekday-expenses/server/queries.ts` y `lib/weekday-expenses/server/__tests__/queries.test.ts` (también US3, US4). Todo por `sql` con parámetros y centinela; solo `SELECT`. Gasto: `(pending IS NULL OR pending = false) AND destination_fund_id IS NULL`; transferencia: igual con fondo de destino; `is_verified` no interviene. Resumen agrupado por `(period_id, date, es_transferencia)` con suma en centavos, número, marca de negativos y gasto mayor del grupo; calendario por fecha del mes con rango semiabierto; `items` con un solo `WHERE` en una CTE del que salen número, suma y página de 100 en orden `amount DESC, date DESC, id ASC`; en `average`, solo fechas de los meses de los periodos hasta `asOf` (`make_date(year, month + 1, 1)`). Fechas como texto; día con `EXTRACT(ISODOW)`; centavos fuera de entero seguro → error
- [X] T017 [P] [US1] Frente A: función pura en `lib/weekday-expenses/server/build-summary.ts` y `lib/weekday-expenses/server/__tests__/build-summary.test.ts` (también US2, US4): siete días con `total` y `average` (`amountCents` es la suma sin dividir, `count`, `hasNegative`, `largest` por monto, fecha más reciente e `id` menor); fechas consideradas sin repetir y `<= today`; ocurrencias; filas en orden `year, month, name, id` que usan solo las fechas del mes de su periodo; avisos `transfers`, `outsidePeriodMonth`, `outsideAverage`, `outsideRowAverage`. Casos: dos periodos del mismo mes, cruce de mes, fecha futura, periodo sin ocurrencias, febrero bisiesto, montos negativos, solo transferencias, la suma de las filas cuadra con el total
- [X] T018 [US1] Frente A: `GET` en `app/api/dashboard/weekday-expenses/summary/route.ts` con `app/api/dashboard/weekday-expenses/__tests__/summary.test.ts` (también US2, US4): respuesta `SummaryResponse` completa, `today` de Colombia con reloj fijado, periodos inexistentes ignorados, `X-Period-Id` sin efecto, cada parámetro inválido, error de base y parámetros enviados a `sql`
- [X] T019 [P] [US3] Frente A: `GET` en `app/api/dashboard/weekday-expenses/calendar/route.ts` con `app/api/dashboard/weekday-expenses/__tests__/calendar.test.ts`: `CalendarResponse` con `days` solo con gastos, ascendente, sea cual sea el periodo; avisos `transfers` y `otherMonthPeriod` (dos periodos del mismo mes y año son el mismo mes); parámetros inválidos, error de base y parámetros enviados a `sql`
- [X] T020 [US1] Frente A: `GET` en `app/api/dashboard/weekday-expenses/items/route.ts` con `app/api/dashboard/weekday-expenses/__tests__/items.test.ts` (también US2, US3): `scope=weekday` y `scope=date`; `count` y `amountCents` de todos los gastos; 100 por página; `nextOffset` `null` en la última; `offset` mayor que `count` → `items: []`; parámetro que no corresponde → `NOT_ALLOWED`; error de base

## Phase 4: Frente B — Vista de 7 días

**Pruebas del frente**: `pnpm exec jest lib/weekday-expenses/week components/weekday-expenses/week`

- [X] T021 [P] [US1] Frente B: textos y valores en `lib/weekday-expenses/week/view-model.ts` y `lib/weekday-expenses/week/__tests__/view-model.test.ts` (también US2): todas las frases de 7 días de [contracts/ui.md](./contracts/ui.md) (total, promedio, empate, sin gastos, nada que promediar, sin ocurrencias, ningún valor > 0) y su orden de prioridad; ocurrencias ("13 viernes") y "Sin promedio"; porcentaje solo en total, omitido si el total ≤ 0 o algún día es negativo; línea "Gasto más grande: …, $ … (N % de lo gastado/promediado los …)", sin porcentaje si el día tiene un negativo; largo de barra; nombre accesible completo
- [X] T022 [US1] Frente B: siete botones en `components/weekday-expenses/week/weekday-list.tsx` y `components/weekday-expenses/week/__tests__/weekday-list.test.tsx` (también US2): siempre lunes a domingo, uno debajo de otro, con nombre, barra y monto completo; destacado con borde, icono, texto "Mayor gasto" y gasto más grande (nunca solo color); promedio sin porcentaje; se activa con teclado; sin texto blanco sobre `--primary`/`--accent`; sin anchos que obliguen a desplazar en 360 px
- [X] T023 [P] [US4] Frente B: desglose en `lib/weekday-expenses/week/breakdown.ts`, `components/weekday-expenses/week/period-breakdown.tsx` y `components/weekday-expenses/week/__tests__/period-breakdown.test.tsx`: solo con dos o más periodos; `Collapsible` cerrado "Comparar por periodo"; una fila por periodo en orden cronológico con siete valores en la medida y sus mayores marcados con icono; sin porcentajes ni gasto más grande; primera columna fija con nombre y día mayor; región con foco, nombre y desplazamiento horizontal propio; línea de `outsideRowAverage` solo en promedio y si hay
- [X] T024 [US1] Frente B: `components/weekday-expenses/week/week-view.tsx` (`WeekViewProps`) con `components/weekday-expenses/week/__tests__/week-view.test.tsx` (también US2, US4): une T021–T023 con `useLatestFetch(summaryUrl(periodIds))` y los dobles; orden frase → días → avisos (`NoticesBlock`: transferencias, fuera de mes y, solo en promedio, fuera del promedio) → desglose; `periodIds` vacío muestra "Elige al menos un periodo" sin días ni petición; sin gastos, mensaje y siete días en cero; cambiar de medida no pide de nuevo; respuestas en desorden no muestran cifras anteriores; `onOpenDetail` con el `DetailRequest` correcto (`asOf` = `today` y `occurrences` en promedio)

## Phase 5: Frente C — Calendario

**Pruebas del frente**: `pnpm exec jest lib/weekday-expenses/calendar components/weekday-expenses/calendar`

- [X] T025 [P] [US3] Frente C: cálculo en `lib/weekday-expenses/calendar/grid.ts` y `lib/weekday-expenses/calendar/__tests__/grid.test.ts`: semanas de lunes a domingo, fechas sin gasto en cero, totales por columna y del mes (fechas = columnas = total), intensidad `centavos / máximo` entre 0 y 1 y 0 si el valor en pesos ≤ 0, columnas destacadas y frases del calendario (mayor, empate, "No hay gastos confirmados en agosto de 2026", ningún valor > 0)
- [X] T026 [US3] Frente C: cuadrícula en `components/weekday-expenses/calendar/month-grid.tsx` y `components/weekday-expenses/calendar/__tests__/month-grid.test.tsx`: tabla de 7 columnas; cada fecha, también en cero, es un botón con nombre "31 de agosto de 2026, $ 50.000"; fondo `--primary` con opacidad 0–0,5 y texto `text-foreground`; totales de columna como botones que muestran el monto completo al enfocar o pulsar, los destacados con icono; bajo 640 px montos abreviados (desde 640 px solo si no caben); total del mes completo
- [X] T027 [US3] Frente C: `components/weekday-expenses/calendar/calendar-view.tsx` (`CalendarViewProps`) con `components/weekday-expenses/calendar/__tests__/calendar-view.test.tsx`: mes anterior/siguiente vía `onMonthChange`, mes y año visibles, `useLatestFetch(calendarUrl(month))`, carga/error/reintentar, frase, cuadrícula y avisos (transferencias y otro periodo) debajo; sin selector ni medida; `onOpenDetail({ scope: 'date', date })`; respuestas en desorden al navegar rápido

## Phase 6: Frente D — Selección, estado y detalle

**Pruebas del frente**: `pnpm exec jest lib/weekday-expenses/selection hooks/__tests__/use-weekday-expenses-state components/weekday-expenses/selection components/weekday-expenses/detail`

- [X] T028 [P] [US2] Frente D: reglas en `lib/weekday-expenses/selection/rules.ts` y `lib/weekday-expenses/selection/__tests__/rules.test.ts` (también US3): selección en `follow` (activo; si no, el más reciente no futuro; si todos futuros, el más próximo; a igual mes, por `name` y luego `id`); mes del calendario con la misma idea y mes actual sin selección; agrupación por año descendente; año completo/parcial/vacío y marcar/desmarcar (marcar añade); resumen "Agosto 2026", "2025 · 12 periodos", "3 periodos", "Ningún periodo" (el año solo si están todos los suyos, no hay otros y son más de uno)
- [X] T029 [P] [US2] Frente D: estado conservado en `lib/weekday-expenses/selection/storage.ts` y `lib/weekday-expenses/selection/__tests__/storage.test.ts`: campos y valores de [data-model.md](./data-model.md) (`version: 1`, `view`, `measure`, `selectionMode`, `periodIds`, `followedPeriodId`, `calendarMonth` `YYYY-MM` o `null`); un valor ilegible, de otra versión o con forma inválida usa el inicial; clave `budget-tracker-weekday-expenses:main` o `:panel-<i>` según la posición en `parent.frames`
- [X] T030 [US2] Frente D: `hooks/use-weekday-expenses-state.ts` (`WeekdayExpensesState`) con `hooks/__tests__/use-weekday-expenses-state.test.ts` (también US3): todas las transiciones de la tabla de data-model; lee `sessionStorage` en un efecto y no escribe antes (`ready`); con `periodsReady` falso no aplica transiciones ni escribe (caso: recarga con activo `null` y luego el mismo activo conserva el mes); `periodIds` mantiene la referencia si `periods` llega con otra y el mismo contenido; si no queda ninguno, `follow`; selección vacía elegida se conserva; el cambio del periodo efectivo en `follow` recoloca el mes; navegar de mes no toca periodos; dos instancias con claves distintas no se afectan; recarga conserva todo
- [X] T031 [US2] Frente D: `components/weekday-expenses/selection/period-selector.tsx` (`PeriodSelectorProps`) con `components/weekday-expenses/selection/__tests__/period-selector.test.tsx`: botón con el resumen; `Popover` que no se cierra al marcar; "Elegir todos", "Quitar todos", "Solo el periodo activo" (deshabilitada sin activo); años con casilla Radix (`aria-checked="mixed"` y guion si es parcial) y "3 de 12"; todo con teclado; `lang="es"` en el portal; en 360 px ancho disponible y desplazamiento vertical interno; cada cambio llama a `onChange` al momento. Desde un mes, "Quitar todos" + marcar un año son 3 acciones contando abrir
- [X] T032 [P] [US1] Frente D: `components/weekday-expenses/detail/expense-detail-dialog.tsx` (`ExpenseDetailDialogProps`, con su carga de páginas en `components/weekday-expenses/detail/use-expense-items.ts`) y `components/weekday-expenses/detail/__tests__/expense-detail-dialog.test.tsx` (también US2, US3): título del día o fecha, número y suma de todos; en promedio, ocurrencias y promedio; lista con fecha, periodo, categoría, descripción y monto; "Mostrar más" añade 100, conserva el foco y anuncia "200 de 250 gastos", sin repetidos; si número o suma cambian entre páginas, vuelve a la primera; error inicial con reintentar y error de "Mostrar más" junto al botón sin perder la lista; el foco vuelve al botón de origen al cerrar (sin `DialogTrigger`; ver "Detalle" en [contracts/ui.md](./contracts/ui.md))

**Checkpoint de frentes**: cada frente con sus pruebas en verde y sus archivos sin errores de lint ni de tipos.

---

# Bloque 3: Integración (en serie, un solo agente)

## Phase 7: Vista unida

- [X] T033 [US1] Crear `components/weekday-expenses/weekday-expenses-view.tsx` (`WeekdayExpensesViewProps`; no pinta las vistas hasta `ready`) y `components/weekday-expenses/__tests__/weekday-expenses-view.test.tsx` (también US2, US3): contenedor `lang="es"`, título "Gastos por día de la semana", subtítulo "Gasto real confirmado, no presupuesto"; conmutadores "7 días"/"Calendario" y "Total"/"Promedio" (`ToggleGroup`, activo `bg-foreground text-background`); selector solo en 7 días; "Aún no hay periodos creados" (el calendario muestra el mes actual); detalle que se cierra al cambiar periodos, medida, vista o mes. La prueba (con dobles) cubre: abre con el periodo activo, cambia de vista y vuelve, conserva selección y medida, cambio del periodo activo, cierre del detalle, detalle que sigue abierto si `periods` llega con otra referencia y el mismo contenido, opción en `app-sidebar.tsx` y `tab-aware-sidebar.tsx` y título de pestaña de `utils/tab-utils.ts`
- [X] T034 [US1] Crear `app/dashboard/weekday-expenses/page.tsx` y `app/dashboard/weekday-expenses/__tests__/page.test.tsx`: conecta `useBudget()` (periodos, activo, `periodsReady = dataLoaded`) y `colombiaToday`; carga y error de periodos con `LoadState` según "Estados de carga" de [contracts/ui.md](./contracts/ui.md). Casos: un `error` de otra operación con `dataLoaded` no oculta la vista; "Reintentar" llama a `refreshData()` con la base inicializada y recarga la página sin ella. La recarga va en `app/dashboard/weekday-expenses/reload-page.ts`, que la prueba simula: jsdom no deja espiar `location.reload`

## Phase 8: Documentación

- [X] T035 En `README.md`: sustituir `cp .env.example .env.local` por el bloque `cat > .env.local` y quitar la otra mención a `.env.example`; corregir los comandos de `setup-db` y migraciones que no funcionan (`setup-db` es `GET` y todas exigen sesión); documentar la preparación de una base vacía con la secuencia confirmada en T003 (incluido el script SQL, con `psql "$DATABASE_URL_NEW" -f` o el editor SQL de Neon), añadir los datos de ejemplo con `curl` (nombres terminados en "(ejemplo)" y periodos de 2025, para no alterar las cifras de quickstart, que usa 2026) y mencionar la página. Comprobable: `pnpm exec prettier --check README.md`; T037 ejecuta sus comandos de arranque y de datos de ejemplo
- [X] T036 Escribir `docs/feat-weekday-expenses.md`: qué muestra, rutas, reglas de cálculo, estado conservado, límites (240 periodos, fuera del panel dividido, sin índice) y la limitación del menú en teléfono. Comprobable: `pnpm exec prettier --check docs/feat-weekday-expenses.md`

## Phase 9: Cierre de la primera historia P1 (con base y aplicación reales)

- [X] T037 [US1] Persistencia y API reales: crear `tests/integration/weekday-expenses/routes.int.test.ts` (datos solo por las rutas, año al azar, usa `helpers.ts`; lo que falte va dentro de este archivo): la suma de los siete días más las transferencias es igual a `totalExpenses` de `GET /api/dashboard` sin fondo; pendientes, transferencias y no verificados; suma de fechas = total del mes; 250 gastos en tres páginas sin repetidos ni faltantes; el detalle suma lo mismo que resumen y calendario; el detalle en promedio, con un `asOf` del año usado, trae solo las fechas consideradas. Correr solo `pnpm exec jest -c jest.integration.config.js tests/integration/weekday-expenses`. Con la aplicación arrancada según el README, ejecutar quickstart §2–§3 y después los comandos de datos de ejemplo del README (en ese orden: la limpieza de §2 borra todo lo terminado en "(ejemplo)"), incluido el 401 sin sesión
- [X] T038 [US1] Recorrido en navegador real de [quickstart.md](./quickstart.md) §4 (1280×800 y 360×800, claro y oscuro, solo teclado, red cortada, recarga, dos pestañas) con un solo `pnpm dev`. Comprobable: cada uno de los 10 pasos anotado como pasa o falla en `~/orca/evidence/006-weekday-expenses/walkthrough.md`; los fallos se corrigen en el archivo que corresponda con su prueba. Detener `pnpm dev` al terminar
- [ ] T039 [US1] **Condicionada a P1**: crear `tests/e2e/playwright.config.ts` (proyectos 1280×800 y 360×800, aplicación contra `TEST_DATABASE_URL`, varios procesos en paralelo con datos propios por proceso) y poner 360×800 como tamaño de teléfono en la tabla de `pnpm check` de `README.md`. No instalar nada: sin las dependencias aprobadas e instaladas, no se crea
- [ ] T040 [US1] **Condicionada a P1**: `tests/e2e/weekday-expenses/week.spec.ts`: flujo de 7 días, selección de un año y desglose (US1, US2, US4), escritorio y teléfono, con revisión axe sin problemas graves; en teléfono se entra por la dirección. Correr solo ese archivo
- [ ] T041 [US3] **Condicionada a P1**: `tests/e2e/weekday-expenses/calendar.spec.ts`: calendario, navegación de mes, detalle de una fecha, escritorio y teléfono, con revisión axe. Correr solo ese archivo

## Phase 10: Revisión del cambio

- [X] T042 Revisar `git diff --stat main...` y `git status --short` y listar en `~/orca/evidence/006-weekday-expenses/diff-review.md` cada archivo fuera de las carpetas de la función y cada uno que no sea producto ni prueba, con su motivo. Comprobable: los compartidos son solo los de plan.md (`app-sidebar.tsx`, `tab-aware-sidebar.tsx`, `tab-utils.ts`, `package.json`, `scripts/check.mjs`, `jest.integration.config.js`, `README.md`); sin cambios en `lib/db.ts`, `components/ui/*`, `context/*` ni en pantallas existentes; ningún ID de requisito o historia en código o títulos de prueba

---

# Verificación (no la hace Jarvis)

- [ ] T043 **Puerta (Jocasta)**: `pnpm check` una vez, con la base de `~/orca/evidence/006-weekday-expenses/local-db/README.md`; separar fallos anteriores de nuevos; salida guardada en `~/orca/evidence/006-weekday-expenses/`. Sin P1, `test:e2e` queda en rojo como riesgo abierto
- [ ] T044 **Smoke (Dum-E)**: aplicación arrancada desde `README.md`, contra la base de pruebas de `~/orca/evidence/006-weekday-expenses/local-db/README.md`; un escenario por comportamiento en `~/orca/evidence/006-weekday-expenses/smoke-tests/` ("NN - WHEN …, THEN …") con petición, respuesta, resultado y captura, incluidos 401, transferencia excluida, cruce de mes y parámetro inválido
- [ ] T045 **Revisión de interfaz (Heimdall)**: 1280×800 y 360×800, claro y oscuro, teclado, lector de pantalla (nombres accesibles), contraste ≥ 4,5:1, sin desplazamiento horizontal, sin problemas graves de accesibilidad; medir SC-001 (< 10 s hasta leer la frase) y SC-002 (≤ 3 acciones). Informe en `~/orca/evidence/006-weekday-expenses/`
- [ ] T046 **Medición de SC-004 (White Vision)**: [quickstart.md](./quickstart.md) §5 con `next build` y `next start` contra la base de medición; programa de carga en `~/orca/evidence/006-weekday-expenses/performance/`; 24 periodos y 10 000 gastos creados por la API; 20 intentos por acción, al menos 19 bajo 2 s en cada una; guardar tiempos y entorno. La base local no mide la red ni el arranque de Neon: decirlo en el informe. Si falla, seguir D11 de research.md sin migrar por cuenta propia

---

## Dependencias y orden

- T001 → T002 → T003 → T004 → T005–T012 (T010 usa T005) → T013 → T014.
- Frentes: solo dependen de la base.
  - A: T015, T017 → T016 → T018, T019 → T020.
  - B: T021 → T022; T023 → T024.
  - C: T025 → T026 → T027.
  - D: T028, T029 → T030; T028 → T031; T032 aparte.
- Integración: los cuatro frentes → T033 → T034 → T035, T036 → T037 → T038 → T039 → T040, T041 → T042.
- Verificación: tras T042. T043 primero; T044–T046 después.

```text
Base (T001–T014)
 ├─ Frente A (T015–T020) ─┐
 ├─ Frente B (T021–T024) ─┤
 ├─ Frente C (T025–T027) ─┼─ Integración (T033–T042) ─ Verificación (T043–T046)
 └─ Frente D (T028–T032) ─┘
```

**Paralelismo**: cuatro agentes a la vez en el bloque 2. Dentro de cada frente, las tareas `[P]` (A: T015 con T017, y T019 junto a T018 una vez hecha T016; B: T021 con T023; C: ninguna en paralelo real; D: T028, T029 y T032).

## Historias: prueba independiente

| Historia | Prioridad | Cómo se comprueba | Tareas de frente |
|---|---|---|---|
| US1 Días de la semana | P1 | Un periodo conocido: siete totales, porcentajes y día mayor coinciden con el cálculo a mano; detalle que suma igual | T015–T018, T020–T022, T024, T032 |
| US2 Muchos periodos | P1 | Tres periodos suman en cada día; marcar un año elige todos los suyos | T028–T031 |
| US3 Calendario | P1 | Monto por fecha, total por columna y navegación de mes | T019, T025–T027 |
| US4 Mes a mes | P2 | Dos periodos con distinto día mayor, cada uno en su fila | T023 |

**Entrega**: las cuatro historias juntas. T033 une los cuatro frentes, así que no hay una entrega parcial con solo US1.

## Cobertura de requisitos

| Requisito | Tareas | Requisito | Tareas |
|---|---|---|---|
| FR-001 | T013, T033 | FR-019 | T010, T017, T019 |
| FR-002 | T033 | FR-020 | T010, T016, T017, T020, T023, T024 |
| FR-003 | T017, T022, T024 | FR-021 | T005, T007, T017 |
| FR-004 | T021, T022, T025, T027 | FR-022 | T017, T021, T022 |
| FR-005 | T018, T031 | FR-023 | T033, T042 |
| FR-006 | T028, T031 | FR-024 | T012, T024, T027 |
| FR-007 | T028, T030 | FR-025 | T028, T030 |
| FR-008 | T017, T033 | FR-026 | T027, T033 |
| FR-009 | T023 | FR-027 | T029, T030, T033 |
| FR-010 | T019, T025, T026 | FR-028 | T005, T017, T021, T025 |
| FR-011 | T027 | FR-029 | T028, T031 |
| FR-012 | T016, T020, T032 | FR-030 | T005, T022, T026, T038 |
| FR-013 | T016, T037 | SC-001 | T045 |
| FR-014 | T006, T016 | SC-002 | T031, T045 |
| FR-015 | T016, T018–T020 | SC-003 | T017, T025, T037 |
| FR-016 | T037, T044 (middleware existente) | SC-004 | T046 |
| FR-017 | T022, T026, T031, T032, T045 | SC-005 | T038, T040, T041, T045 |
| FR-018 | T010, T017, T019, T024, T027 | | |

**Límite conocido de SC-005**: en teléfono no hay botón que abra el menú (ya ocurre en toda la aplicación; P2 queda fuera de esta entrega), así que la función se abre por su dirección. La revisión automática de accesibilidad depende de P1.

## Bloques, frentes y archivos

| Bloque / frente | IDs | Cantidad | Archivos que posee |
|---|---|---|---|
| **Base** | T001–T014 | 14 | `types/weekday-expenses.ts`; `lib/weekday-expenses/{money,dates,highlight,api-client,notices}.ts`; `lib/weekday-expenses/__tests__/**`; `hooks/use-latest-fetch.ts` y `hooks/__tests__/use-latest-fetch.test.ts`; `components/weekday-expenses/shared/**`; `components/app-sidebar.tsx`; `components/tabs/tab-aware-sidebar.tsx`; `utils/tab-utils.ts`; `package.json`; `scripts/check.mjs`; `jest.integration.config.js`; `tests/integration/weekday-expenses/{database.int.test,helpers}.ts`; fuera del repo, `local-db/` |
| **Frente A** | T015–T020 | 6 | `lib/weekday-expenses/server/**`; `app/api/dashboard/weekday-expenses/**` |
| **Frente B** | T021–T024 | 4 | `lib/weekday-expenses/week/**`; `components/weekday-expenses/week/**` |
| **Frente C** | T025–T027 | 3 | `lib/weekday-expenses/calendar/**`; `components/weekday-expenses/calendar/**` |
| **Frente D** | T028–T032 | 5 | `lib/weekday-expenses/selection/**`; `hooks/use-weekday-expenses-state.ts` y `hooks/__tests__/use-weekday-expenses-state.test.ts`; `components/weekday-expenses/{selection,detail}/**` |
| **Integración** | T033–T042 | 10 | `components/weekday-expenses/weekday-expenses-view.tsx` y `components/weekday-expenses/__tests__/**`; `app/dashboard/weekday-expenses/**`; `README.md`; `docs/feat-weekday-expenses.md`; `tests/integration/weekday-expenses/routes.int.test.ts`; `tests/e2e/**` (P1) |
| **Verificación** | T043–T046 | 4 | Solo evidencia fuera del repo |

## Phase 11: Convergence

- [ ] T047 En `components/weekday-expenses/detail/expense-detail-dialog.tsx`, no decir "No hay gastos confirmados" cuando la medida es promedio y la lista está vacía: puede haber gastos confirmados que solo quedaron fuera del promedio (fecha futura o fuera de los meses elegidos). Usar un texto propio, por ejemplo "No hay gastos para promediar en las fechas transcurridas", y cubrirlo en `components/weekday-expenses/detail/__tests__/expense-detail-dialog.test.tsx` per FR-012 (partial)
- [ ] T048 En `tests/integration/weekday-expenses/routes.int.test.ts`, fijar el reloj en lugar de comparar `today` con `colombiaToday(new Date())`, que falla si la medianoche de Colombia cae entre la petición y la comprobación; dejar reales los temporizadores que necesita el driver per Constitution II (partial)
