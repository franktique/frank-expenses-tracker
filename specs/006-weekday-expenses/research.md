# Research: Gastos por día de la semana y calendario del mes

**Fecha**: 2026-12-28 | **Spec**: [spec.md](./spec.md) | **Plan**: [plan.md](./plan.md)

Lo marcado "comprobado" se leyó en el código de esta rama. Lo marcado "por medir" no se ha ejecutado: `node_modules` no está instalado y no hay `.env*` en este worktree ni en el checkout principal.

## D1. El servidor agrega por periodo y fecha; TypeScript puro hace el resto

- **Decisión**: el resumen de 7 días sale de una consulta que agrupa `expenses` por `(period_id, date, es_transferencia)`. Devuelve suma en centavos, número, si hay montos negativos y el gasto más grande de cada grupo. Una función pura convierte esas filas en días de la semana, promedios, desglose y avisos.
- **Motivo**: con 24 periodos son unas 750 filas, no 10 000. Las reglas difíciles (fechas consideradas, cruces de mes, periodos repetidos, empates) quedan en código que se prueba sin base de datos. Una respuesta trae total y promedio, así que cambiar de medida no pide nada al servidor.
- **Alternativas**: calcular en el cliente con `useBudget().expenses` (el contexto ya carga todos los gastos, comprobado) evitaría la API, pero los montos llegan sin sumar, el detalle no se pagina en el servidor y la vista dependería de una copia que puede estar vieja. Resolver todo en SQL deja las reglas en una consulta larga que Jest no prueba.

## D2. Montos en centavos enteros

- **Decisión**: SQL entrega `(SUM(amount) * 100)::bigint::text`; el servidor lo convierte con `Number` y falla con `INTERNAL_ERROR` si no es un entero seguro. Toda división pasa por un único `divideRoundHalfUp(numerador, denominador)` hecho con `BigInt()`.
- **Motivo**: `amount` es `DECIMAL(15,2)`. Un decimal binario rompe empates y porcentajes. `BigInt()` como función compila con `target: ES6`; los literales `1n` no.
- **Mitad hacia arriba** significa hacia +∞: 0,50 → 1 y −0,50 → 0. `formatCurrency` de `lib/utils.ts` recibe siempre pesos ya redondeados, porque `Intl` redondea −0,5 en sentido contrario.
- **Alternativa**: `parseFloat`, como en el panel principal: descartado por FR-021 y SC-003.

## D3. Fechas como texto `YYYY-MM-DD`

- **Decisión**: SQL devuelve `to_char(date, 'YYYY-MM-DD')`. El día de la semana usa `EXTRACT(ISODOW)` en SQL y `Date.UTC` en TypeScript (1 = lunes). "Hoy" sale de `Intl.DateTimeFormat` con `America/Bogota` y un `Date` recibido como argumento.
- **Motivo**: el driver puede convertir `DATE` en un `Date` local y mover el día. Recibir el reloj permite probar sin la hora real.
- `periods.month` va de 0 a 11 (comprobado en `app/api/periods/route.ts`). La conversión a `YYYY-MM` vive en una sola función, `periodMonthKey`. `PeriodSchema` dice 1–12 y está equivocado: no se usa.

## D4. Tres rutas GET de solo lectura

- **Decisión**: `summary`, `calendar` e `items` bajo `/api/dashboard/weekday-expenses/`. Detalle en [contracts/api.md](./contracts/api.md).
- **Motivo**: cada vista pide solo lo suyo. El middleware ya exige sesión en toda ruta `/api/*` no listada como pública (comprobado), así que FR-016 no añade código.
- **Límite**: 240 periodos por petición (20 años, unos 9 KB de URL), con error 400 por encima. No se usa POST porque es una lectura.
- **Errores**: `{ errorCode, message, errorDetails }`, la forma de `lib/business-projections/api-errors.ts`. No se importa: sus códigos son de otra función.

## D5. Transferencias y pendientes

- **Decisión**: gasto es `(pending IS NULL OR pending = false) AND destination_fund_id IS NULL`, igual que `fetchActualSpendingByPaymentType` (`lib/columnar-plan/actual-amounts.ts`). Las transferencias son la misma condición con `destination_fund_id IS NOT NULL`, y solo alimentan su aviso.
- **SC-003**: con un periodo, suma de los siete días + transferencias = `totalExpenses` de `GET /api/dashboard` sin fondo. Se comprueba en la suite de persistencia.

## D6. Detalle paginado

- **Decisión**: una sola consulta con una CTE `matching`; de ella salen el número, la suma y una página de 100. Orden: `amount DESC, date DESC, id ASC`. El desplazamiento es 0, 100, 200…
- **Motivo**: un solo `WHERE` evita que la lista y su suma usen filtros distintos, y una sola consulta lee la misma foto de los datos. `expenses` no guarda fecha de creación, así que `id` es el desempate fijo.
- **Datos que cambian entre páginas**: si el número o la suma de una página difieren de la primera, el cliente descarta la lista y vuelve a pedir la primera.
- El gasto más grande del día usa el mismo orden, así que siempre es el primero del detalle.
- El promedio recibe `asOf`, el `today` del resumen, para que lista y promedio no discrepen a medianoche.

## D7. Estado por instancia

- **Decisión**: `sessionStorage`, con clave `budget-tracker-weekday-expenses:<instancia>`. La instancia es `main` en la ventana principal y `panel-<i>` en un iframe, donde `i` es la posición de la ventana en `parent.frames`. Se calcula al montar y no cambia mientras viva.
- **Motivo**: `sessionStorage` dura hasta cerrar la pestaña y sobrevive a la recarga. El panel dividido es un iframe del mismo origen y lo comparte (comprobado en `components/split-view-panel.tsx`), por eso hace falta el sufijo. La posición se conserva al recargar; un identificador aleatorio en memoria, no.
- **Límite**: si se cierra el panel 1 y luego se recarga, el antiguo panel 2 toma la posición del 1. Hoy no puede ocurrir: la función no está en `PANEL_ROUTES`.
- **Alternativas**: solo la URL se pierde, porque las pestañas internas navegan por ruta. `Tab.state` del `TabProvider` obliga a tocar un archivo compartido.
- **Hidratación**: la página se renderiza en el servidor antes de saber si hay sesión, así que el estado se lee en un efecto y no se escribe nada hasta haberlo leído.

## D8. Seguir al periodo activo

- **Decisión**: el estado guarda `selectionMode: 'follow' | 'custom'` y `followedPeriodId`. `followedPeriodId` es el último periodo efectivo mostrado en `follow` (el activo o, sin él, el que da la regla). Si con los periodos ya cargados el efectivo difiere de él, cuenta como cambio de periodos: `calendarMonth` vuelve a `null` y se cierra el detalle.
- "Solo el periodo activo" vuelve a `follow`. La spec no lo dice; es lo que indica "volver al periodo activo".
- Los periodos inexistentes se quitan solo con `dataLoaded = true`. Con el contexto cargando, la lista vacía borraría la selección. El campo `error` del contexto no sirve para esto: también lo escriben las mutaciones que fallan, con los periodos ya cargados (comprobado).

## D9. Interfaz con lo que ya existe

- **Decisión**: Radix ya instalado, a través de `components/ui`: `Popover` para el selector (sigue abierto al marcar), `Dialog` para el detalle, `Collapsible` para avisos y desglose, `ToggleGroup` para vista y medida. Las barras y la intensidad son CSS. Sin Recharts y sin dependencias nuevas.
- **Año parcial**: `components/ui/checkbox.tsx` pinta la misma marca para "todos" y "parcial" (comprobado). El selector usa la primitiva de Radix con un guion y añade el texto "3 de 12". No se cambia `components/ui`.
- **Contraste**: `--primary` y `--accent` son naranja con texto blanco, unos 2,8:1, por debajo de 4,5:1. La función no pone texto sobre esos fondos a plena intensidad; ver [contracts/ui.md](./contracts/ui.md).
- **Idioma**: el documento declara `lang="en"`. La página pone `lang="es"` en su contenedor y en los contenidos que se montan en un portal.

## D10. Menú, pestaña y teléfono

- **Comprobado**: el menú visible es `components/app-sidebar.tsx`. `TabAwareSidebar` solo lo usa `TabLayout`, que solo usa `EnhancedConditionalLayout`, que nadie importa. Añadir la opción allí no tiene efecto visible; se hace en una línea para no separar las dos listas.
- **Tercer archivo compartido**: el título de la pestaña interna sale de `utils/tab-utils.ts`. Sin una entrada, diría "Dashboard / Weekday Expenses", en inglés.
- **Problema existente**: por debajo de 768 px el menú se abre como hoja lateral, pero los únicos botones que la abren están dentro del propio menú. `SidebarTrigger` no se usa. En un teléfono sin teclado no hay forma de abrir el menú, ni esta función desde él. Ver P2 en el plan.

## D11. Rendimiento (SC-004)

- **Decisión**: sin índice y sin migración. `expenses` no tiene índice por `period_id` ni por `date` (comprobado en `app/api` y `scripts`), pero recorrer 10 000 filas debería ser rápido. Por medir.
- **Cómo se mide**: `next build` y `next start` contra una base dedicada con 24 periodos y 10 000 gastos creados por la API; 20 intentos por acción, medidos en un navegador desde la acción hasta ver el resultado. Pasos en [quickstart.md](./quickstart.md) §5.
- **Si falla**: guardar `EXPLAIN (ANALYZE, BUFFERS)`. Solo si el tiempo está en el recorrido de la tabla se propone una migración con índice `(period_id, date)`, como cambio aparte y aprobado.
- No va como prueba de Jest: dependería de la red y fallaría a veces (principio II).

## D12. Base de datos para pruebas y smoke

- **Decisión**: nunca la base real. `TEST_DATABASE_URL` apunta a un PostgreSQL local, en un contenedor propio y desechable, con un puente que habla el protocolo HTTP de Neon. Todo vive en `~/orca/evidence/006-weekday-expenses/local-db/`, fuera del repositorio, y el redireccionamiento se hace al arrancar Node, sin tocar `lib/db.ts`. No hace falta una base de Neon del usuario; `tests/shared/test-db-guard.ts` rechaza que coincida con `DATABASE_URL_NEW`. La medición usa otra base, para que sus 10 000 gastos no ensucien las pruebas.
- **Límite**: no mide la red ni el arranque de Neon.
- El esquema se crea desde una base vacía: crear una categoría usa columnas de varias migraciones y la tabla `category_fund_relationships`, que solo existe como script SQL, sin endpoint (comprobado).
- Para el smoke, la aplicación arranca con `DATABASE_URL_NEW="$TEST_DATABASE_URL"` en la línea de comandos: Next no pisa con `.env.local` una variable ya definida.
- **Aislamiento**: el calendario lee todos los gastos del mes, también los de otras corridas. Cada corrida elige al azar un año entre 2100 y 2899 que no tenga periodos ni gastos (lectura con `sql`). Como son años futuros, el resumen real no tiene ocurrencias; el promedio del detalle se prueba con un `asOf` de ese año.
- **Montos en cero o negativos**: ningún endpoint los crea. Se prueban en unidad y con `sql` simulado, no con escrituras directas.

## D13. Arranque documentado (principio III)

- **Comprobado**: el README pide `cp .env.example .env.local`, pero ese archivo no existe y `.gitignore` ignora `.env*`.
- **Decisión**: en el README, sustituir ese paso por el bloque `cat > .env.local` que ya usa en "Proyectar ingresos", y añadir una sección corta con `curl` que crea dos periodos, una categoría, unos gastos y una transferencia. Es el patrón que ya sigue el README.
- **Hueco existente**: el README dice que `/api/setup-db` basta para iniciar la base, y no es así (D12). La sección nueva documenta la secuencia completa, una vez confirmada contra una base vacía.
- No se crean `.env.example`, sembradores ni cambios en `.gitignore`.

## D14. Pruebas de navegador

- `@playwright/test` y `@axe-core/playwright` no están instalados y falta `tests/e2e/playwright.config.ts`. Quedan planeadas y **condicionadas a la aprobación del usuario**. Sin ella, `test:e2e` sigue en rojo y se reporta. La revisión en un navegador real se hace igual, pero no la sustituye.
