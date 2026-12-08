# Research: Plan columnar (simulación multi-mes)

**Feature**: `specs/001-simulacion-columnar/spec.md` · **Fecha**: 2026-12-08

Cada sección sigue el formato *Decision / Rationale / Alternatives considered*. Los puntos R1–R7 resuelven los 7 temas que la spec dejó explícitamente para el plan; R8 en adelante salen del Technical Context.

---

## R1. Conversión de meses (periods 0–11 vs. 1–12)

**Hechos verificados en el código**

- `periods.month` es `INTEGER` 0–11: `app/api/periods/route.ts:28` rechaza `month < 0 || month > 11`.
- `types/funds.ts:589` valida `month: z.number().int().min(1).max(12)` (otro modelo, 1–12).

**Decision**

- El plan identifica cada mes con un entero absoluto **`monthKey = year * 12 + monthIndex0`**, donde `monthIndex0` va de 0 a 11 (enero = 0). Es el mismo índice que usa `periods.month`, así que el cruce con periodos reales es `monthKey === period.year * 12 + period.month`, sin sumar ni restar 1.
- La tabla `columnar_plans` guarda `start_month_key INTEGER` y `month_count SMALLINT`. Los meses del plan son `[start_month_key, start_month_key + month_count − 1]` y son consecutivos por construcción (cumple FR-005 sin tabla de meses).
- Toda conversión vive en un único módulo puro, `lib/columnar-plan/months.ts`: `toMonthKey(year, month0)`, `fromMonthKey(key) → { year, month0 }`, `periodToMonthKey(period)`, `formatMonthLabel(key) → "ene 2027"` y `monthKeyToIso(key) → "2027-01"` (para el nombre del .xlsx). **Está prohibido** usar los esquemas Zod de `types/funds.ts` (1–12) con meses del plan o de periodos.
- Las pruebas unitarias fijan los bordes: enero (0) ↔ "2027-01", diciembre (11) ↔ "2027-12", el cruce de año (dic 2027 + 1 = ene 2028) y un periodo `{year: 2027, month: 0}` que debe emparejar con el primer mes de un plan que arranca en enero 2027.

**Rationale**: un entero absoluto hace triviales "agregar mes anterior" (`start_month_key − 1`), "eliminar primer mes" (`+1`) y el borrado de celdas fuera de rango. Además, las celdas no se re-indexan al extender el plan hacia atrás.

**Alternatives considered**: (a) Guardar `year` + `month` 1–12 en cada celda. Obliga a convertir en cada cruce con periodos, que es justo el bug que se quiere evitar. (b) Índice relativo al inicio del plan. "Agregar mes anterior" obligaría a reescribir todas las celdas.

---

## R2. Endpoint batch de celdas (acciones masivas = un lote)

**Hecho verificado**: `lib/db.ts` envuelve `neon()` (driver HTTP) y **no expone transacciones**. Cada sentencia hace autocommit.

**Decision**

- Un solo endpoint `PUT /api/columnar-plans/[id]/cells` recibe `{ baseRevision, changes: [{ rowId, monthKey, amount }], createRows?: [...] }`. Lo usan la edición de celda individual (lote de 1), rellenar, copiar, incremento, pegado, precarga, vaciar mes, duplicar mes sobre un mes existente, y deshacer/rehacer.
- **Atomicidad sin transacción**: el route handler arma **una sola sentencia SQL** con CTEs que modifican datos (`INSERT … ON CONFLICT DO UPDATE` sobre `unnest(...)`, `DELETE` de las celdas con `amount = 0`, inserción opcional de filas nuevas y `UPDATE columnar_plans SET revision = revision + 1`). En PostgreSQL una sentencia con CTEs es atómica.
- **Almacenamiento disperso**: `amount = 0` borra la celda; una celda ausente vale 0 (FR-013).
- **Validación en servidor** con Zod (`types/columnar-plan.ts`): `amount` entre 0 y 999 999 999 999 con ≤ 2 decimales, enviado como **string decimal** para no perder precisión. Como máximo 24 000 cambios (120 × 200). Las filas deben pertenecer al plan y los `monthKey` deben estar en el rango del plan. Los cambios que no cumplen se **ignoran y se cuentan** en `skipped`, no hacen fallar el lote; así una pestaña desfasada no rompe el resto del lote.
- Los IDs de filas nuevas (precarga que crea "fila nueva") se generan en el cliente con `crypto.randomUUID()`. Así una sola sentencia inserta filas y celdas sin un paso intermedio para mapear IDs.
- Para el resto de inserciones multi-tabla (crear plan, duplicar plan, copiar estructura) el handler genera los UUID con `crypto.randomUUID()` y también arma una sola sentencia con CTEs.

**Rationale**: cumple "acción masiva = un lote" (FR-021) y deja el autoguardado de deshacer/rehacer en una sola petición.

**Alternatives considered**: (a) Un endpoint por celda: 24 000 peticiones para un pegado máximo e imposible de hacer atómico. (b) `neon` en modo `Pool`/WebSocket para tener transacciones: añade otro cliente de BD fuera del patrón `sql` del repo. (c) Recibir el plan completo en un PUT: payloads grandes y anula la concurrencia por celda.

---

## R3. Exportación a Excel reutilizando `lib/excel-export-utils.ts`

**Hechos verificados**: el módulo usa `xlsx@0.18.5` (ya en `package.json`), genera el libro en el navegador (`downloadExcelFile`) y aplica el formato numérico `"$"#,##0` con `applyCurrencyFormat` (privada).

**Decision**

- Agregar al mismo archivo `generateColumnarPlanExcel(model: ColumnarExportModel): XLSX.WorkBook` y `generateColumnarPlanFilename(name, firstKey, lastKey)`, y **exportar** `applyCurrencyFormat` (hoy es privada) para reutilizarla. `downloadExcelFile` se reutiliza tal cual.
- El modelo de exportación lo produce un **builder puro**, `lib/columnar-plan/export-model.ts`, a partir del mismo motor de cálculo de la grilla (R8). Así SC-004 ("el archivo coincide con la pantalla") se garantiza por construcción: los totales salen de una sola función.
- Filas: Saldo inicial (valor solo en la columna del primer mes; Total anual, Total y Promedio vacíos, no en 0); sección Ingresos (filas + subtotal); Gastos (subgrupos con su subtotal, filas sin subgrupo, subtotal de sección); Ahorros (filas + subtotal); Neto; Saldo acumulado; Ahorro acumulado; Total disponible + ahorrado. Se omiten las filas ocultas y **se ignora el estado de colapso** (todo expandido).
- Columnas: Concepto | meses de cada año seguidos de "Total <año>" | Total | Promedio.
- Valores calculados, nunca fórmulas (celdas `t: 'n'`).
- Nombre de archivo: `"<plan>-<AAAA-MM>_<AAAA-MM>.xlsx"`. Se sanea reemplazando `[\\/:*?"<>|]` y caracteres de control por `-`, se colapsan los espacios y se recorta la base a 80 caracteres. Se conservan los acentos (`Proyección 2027-2027-01_2027-12.xlsx`).
- No se crea endpoint de exportación: el cliente ya tiene el plan completo en memoria.

**Alternatives considered**: (a) Endpoint servidor como `/api/simulations/[id]/export`: duplicaría el motor de cálculo en servidor. (b) Una librería nueva (exceljs): no hace falta.

---

## R4. Dónde se guarda el estado de colapso por plan

**Decision**: en servidor, en la columna `columnar_plans.view_state JSONB`, con forma `{ collapsedSections: ('income'|'expense'|'saving')[], collapsedSubgroupIds: uuid[], collapsedYears: number[], compareWithActual?: boolean }`, validada con Zod. Se guarda con `PATCH /api/columnar-plans/[id]` (`{ viewState }`) y un *debounce* de 500 ms. **No incrementa `revision`** porque no es un dato del plan, y para este campo gana la última escritura sin aviso.

**Rationale**: FR-022 pide conservarlo **por plan** y US3-AS5 al reabrir. Guardarlo en servidor funciona igual en pestañas, split-view y otro navegador, y se borra en cascada con el plan. Los IDs de subgrupos eliminados se limpian al leer.

**Alternatives considered**: `localStorage` (como `simulation_${id}_category_order`). Se pierde entre navegadores y deja basura al borrar planes; además esa misma limitación es la que obliga a FR-009a a avisar "si están guardados en este navegador".

---

## R5. Concurrencia (dos pestañas o split-view, autoguardado, deshacer por sesión)

**Decision: gana la última escritura por celda, con detección y aviso.**

1. `columnar_plans.revision INTEGER` se incrementa en cada escritura de datos (celdas, filas, subgrupos, meses, nombre, saldo inicial). Cada respuesta devuelve la nueva `revision`.
2. Cada petición de escritura envía `baseRevision`, la última revisión que vio esa instancia. El servidor **siempre aplica** el cambio (last-write-wins a nivel de celda, porque el lote solo toca las celdas enviadas). Si `baseRevision` difiere de la revisión previa a aplicar, la respuesta incluye `conflict: true`.
3. Con `conflict: true` el cliente muestra un aviso no bloqueante: *"Este plan cambió en otra pestaña o ventana. Recarga para ver los últimos datos."* con botón **Recargar**. Recargar vuelve a pedir el plan y **vacía la pila de deshacer**, porque sus valores "antes" ya no son fiables.
4. En el mismo navegador, un `BroadcastChannel('columnar-plan')` publica `{ planId, revision, instanceId }` después de cada guardado. Otra instancia montada del mismo plan (otra pestaña de la app o un panel de split-view) muestra el mismo aviso de inmediato, sin esperar a su próxima escritura. Si `BroadcastChannel` no existe, se degrada al punto 2.
5. La pila de deshacer es **por instancia montada**, en memoria (FR-021). Deshacer envía los valores "antes" como un lote normal y puede sobrescribir un cambio de la otra instancia. Es aceptable porque el aviso ya alertó al usuario, la app tiene un solo usuario (Assumptions) y se documenta como comportamiento conocido.

**Rationale**: es la opción más simple que no pierde datos en silencio (SC-005) y no bloquea la edición.

**Alternatives considered**: (a) Bloqueo optimista con rechazo 409: obliga a fusionar en el cliente y bloquea el autoguardado. (b) Bloqueo de edición por pestaña: degrada el split-view, que es un caso de uso real. (c) CRDT o sincronización en tiempo real: desproporcionado para una app de un solo usuario.

---

## R6. Casos de prueba de parseo del pegado

**Inconsistencia detectada (resuelta en /speckit-analyze: FR-020 ya está alineado).** FR-020 decía "un separador seguido de exactamente 3 dígitos se lee como miles", pero la instrucción para el plan pide que `"1,500"` en formato colombiano sea **1,5**. Se resuelve así: **la regla de los 3 dígitos aplica al punto (separador de miles en formato colombiano). La coma es siempre decimal salvo que aparezca más de una vez.** Esto cumple los ejemplos de la spec (`"1.500"` = 1500, `"1.250.000,50"` = 1250000,50) y el caso pedido (`"1,500"` = 1,5). FR-020 ya lo refleja.

**Algoritmo** (`lib/columnar-plan/paste-parse.ts`, función pura `parsePastedAmount(raw): { ok: true; cents: number } | { ok: false; reason: 'invalid' | 'negative' | 'decimals' | 'max' } | { empty: true }`). Es el **parser único** de montos escritos por el usuario: lo usan el pegado y también la edición de una celda (que traduce cada `reason` a su mensaje en línea). Por eso se implementa en la fase Foundational, antes que la grilla:

1. Quitar `$`, espacios, NBSP (` `) y tabulaciones internas. Si queda vacío, el resultado es `empty`: la celda se salta y no cuenta como omitida.
2. Un signo `-` inicial o un valor entre paréntesis hace el valor inválido con `reason: 'negative'` (no se permiten negativos, FR-013). Cualquier otro carácter fuera de `[0-9.,]` lo hace inválido con `reason: 'invalid'`.
3. Si hay `.` y `,` a la vez, el separador que aparece **último** es el decimal y el otro es de miles. El de miles debe agrupar de a 3 dígitos; si no, el valor es inválido (`invalid`).
4. Si solo hay `.`: si **todos** los grupos tras cada `.` tienen exactamente 3 dígitos, son miles. Si hay **un solo** `.` seguido de 1–2 dígitos, es decimal. Cualquier otra combinación es inválida.
5. Si solo hay `,`: con **una** coma, es decimal. Con varias, son miles y los grupos deben tener 3 dígitos.
6. Después de normalizar, más de 2 decimales **significativos** hacen el valor inválido con `reason: 'decimals'` (`"1,500"` → 1,500 → 1,5 es válido; `"1,234"` es inválido). Un valor > 999 999 999 999 es inválido con `reason: 'max'`. Los grupos mal formados de los pasos 3–5 dan `invalid`.

**Tabla de casos obligatorios** (tests en `lib/columnar-plan/__tests__/paste-parse.test.ts`):

| Entrada | Resultado | `reason` |
|---|---|---|
| `1.500` | 1500 | — |
| `1,500` | 1,5 | — |
| `1,5` / `1,50` | 1,5 | — |
| `1.250.000,50` | 1250000,50 | — |
| `$ 1.250.000` | 1250000 | — |
| `1250000` | 1250000 | — |
| `1.5` | 1,5 | — |
| `1,250,000` | 1250000 | — |
| `1,250,000.50` | 1250000,50 | — |
| `1.234,567` | inválido (3 decimales) | `decimals` |
| `1,234` | inválido (3 decimales significativos) | `decimals` |
| `1.50.000` | inválido (grupo de 2 dígitos) | `invalid` |
| `-500` / `(500)` | inválido (negativo) | `negative` |
| `abc` / `12a` | inválido | `invalid` |
| `0` | 0 (válido, escribe 0) | — |
| `""` / `"   "` | vacío (se salta) | — (`empty`) |
| `999.999.999.999` | 999999999999 | — |
| `1.000.000.000.000` | inválido (excede el máximo) | `max` |

**Parseo del bloque**: `parseClipboardBlock(text)` divide por `\r?\n` y luego por `\t`, ignora una única línea vacía final (Excel la agrega) y rechaza bloques de más de 200 filas × 120 columnas con un mensaje. La distribución sobre la grilla es otra función pura, `planPaste(block, anchor, visibleRowIds, monthKeys)`. Devuelve `{ changes, pasted, skipped, skippedHiddenOrCollapsed }` y se prueba aparte: salta filas ocultas, colapsadas y de totales; salta columnas de Total anual; descarta lo que excede la grilla.

---

## R7. SC-007 verificable (primer mes negativo)

**Decision**

- El motor de cálculo (R8) devuelve `firstNegativeMonthKey: number | null`: el primer mes con `cumulativeBalance < 0`.
- Cada celda de Neto y Saldo acumulado con valor < 0 se renderiza con `data-negative="true"` y la clase `text-destructive` (más fondo suave). La celda del primer mes negativo lleva además `data-first-negative="true"` y un icono `AlertTriangle` con `aria-label="Primer mes con saldo negativo"`.
- La barra superior del plan muestra un **chip persistente** `data-testid="first-negative-indicator"` con el texto *"Saldo negativo desde <mes año>"*. Al hacer clic, desplaza la grilla horizontalmente hasta esa columna (y expande el año si estaba colapsado). Si el año del primer mes negativo está colapsado, el encabezado "Total <año>" también lleva el indicador.
- **Verificación**: (1) unit test del motor: `firstNegativeMonthKey` es correcto con saldo inicial positivo que se agota, con negativo desde el primer mes y con `null` si nunca es negativo; (2) test de componente (RTL): solo las celdas esperadas tienen `data-negative="true"`, exactamente una tiene `data-first-negative="true"` y el chip muestra el mes correcto; (3) un paso manual en quickstart.md.

**Rationale**: el chip fijo hace que la respuesta sea legible en menos de 5 s sin desplazarse (SC-007) y los atributos `data-*` la hacen comprobable automáticamente.

---

## R8. Motor de cálculo y precisión de montos

**Decision**

- El modelo del cliente guarda cada monto en **centavos enteros** (`number`, exacto hasta 9·10¹⁵; el máximo de una celda es 10¹⁴ centavos). La API intercambia montos como **strings decimales** (`"1250000.50"`) porque Neon devuelve `NUMERIC` como string. El parseo string → centavos se hace sin pasar por `parseFloat`.
- Los **agregados** (subtotales, totales anuales, total de fila, Neto, acumulados) se suman en `bigint`. Con 200 filas × 120 meses × 10¹⁴ centavos, la suma pasa de 2⁵³, y la spec exige no perder precisión (Edge Cases, "Montos grandes"). El promedio se calcula como `bigint` dividido entre **todos** los meses del plan y se redondea al peso entero **alejándose de cero en la mitad** (−2,5 → −3), solo para mostrar o exportar; nunca alimenta otro total (FR-015a). En las filas de saldo (Saldo acumulado, Ahorro acumulado, Total disponible + ahorrado), Total anual = valor al cierre del año, Total = valor al último mes y Promedio = `null`.
- `lib/columnar-plan/calculations.ts` expone la función pura `computePlanTotals(plan): PlanTotals`, en O(filas × meses). Calcula subtotales por sección, subgrupo y mes; Neto = Ingresos − Gastos − Ahorros; Saldo acumulado = saldo inicial + Σ Netos; Ahorro acumulado; Total disponible + ahorrado; totales anuales; total y promedio por fila; y `firstNegativeMonthKey`. **Las filas ocultas no suman** (FR-012).
- El formateo usa `Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP' })`, sin decimales cuando el monto es entero (FR-023), con una variante que acepta `bigint`.
- Incremento %: `applyIncrease(cents, pctBasisPoints, k)` calcula en enteros y redondea la mitad hacia arriba al **peso** entero (FR-020), con factor `(1+p)^k` donde `k = floor((i − start) / 12) + 1` si "Repetir cada 12 meses" está activo, o `k = 1` si no. Para que sea exacto con hasta 2 decimales de porcentaje se usa aritmética `bigint` racional: `(10000 + bp)^k / 10000^k`. Tests: 1 000 000 × 1,05 = 1 050 000; ×1,05² = 1 102 500; −100% = 0; 0 sigue en 0; borde de mitad (p. ej. 10 × 1,05 = 10,5 → 11).

**Alternatives considered**: `decimal.js`/`big.js` (dependencia nueva, más lenta); `number` en pesos con decimales (errores de coma flotante en acumulados).

---

## R9. Rendimiento de la grilla (SC-002, SC-003)

**Decision**: sin dependencia nueva de virtualización en v1.

- Se usa una `<table>` con `position: sticky` para el encabezado (top), la columna de concepto (left) y la franja de totales (bottom), dentro de un contenedor con `overflow: auto`.
- Cada fila es un componente `React.memo` con props estables. Las celdas reciben su valor en centavos y un callback estable. Una edición re-renderiza su fila y las filas de totales; no re-renderiza las otras ~80 filas.
- El estado de la grilla vive en un `useReducer` local (`hooks/use-columnar-plan.ts`), **no** en `BudgetProvider`. Así se evita re-renderizar toda la app en cada tecla.
- El recálculo completo (`computePlanTotals`) se envuelve en `useMemo` sobre `[cells, rows, months]`. Son ~5 000 operaciones para 60 × 80, muy por debajo de los 200 ms.
- Colapsar años reduce las columnas renderizadas.
- **Criterio de salida**: si la medición del quickstart (60 meses × 80 filas, perfil de React DevTools) supera 200 ms por edición o se ven saltos al desplazar, se agrega `@tanstack/react-virtual` para virtualizar filas. Queda registrado como contingencia y no como trabajo base.

**Resultado de la medición** (T064): no se pudo usar el Profiler de React DevTools (sesión sin navegador), así que se midió con un benchmark Jest/jsdom: `components/columnar-plan/__tests__/columnar-grid-perf.test.tsx`. Plan de 60 meses × 80 filas (4 800 celdas, 5 columnas "Total <año>" + Total/Promedio); cada edición ejecuta `computePlanTotals` + re-render de la grilla dentro de `act()`. Cinco ediciones: 90,8 / 96,1 / 104,8 / 74,8 / 77,8 ms (mediana ≈ 91 ms) < 200 ms. **No se aplicó la contingencia**: no se agregó `@tanstack/react-virtual`. Limitación: jsdom no mide layout ni pintado del navegador; la verificación visual con el Profiler (quickstart §4) y el desplazamiento fluido siguen pendientes de confirmarse a mano. El test falla si la mediana supera 200 ms.

**Alternatives considered**: AG Grid / Handsontable (pesadas, licencias y estilo ajeno a shadcn); `react-window` desde el inicio (complica el sticky de 3 ejes y no hace falta con ~5 000 celdas).

---

## R10. Autoguardado y reintentos (FR-024, FR-025)

**Decision**: `hooks/use-columnar-autosave.ts` mantiene una cola por `(rowId, monthKey)` donde gana el último valor. Hace *flush* con un *debounce* de 400 ms, o inmediato en acciones masivas, deshacer o rehacer. Cada flush es un lote `PUT /cells`.

- Estados del indicador: `saving` / `saved` / `error`, con el texto "Guardando…", "Guardado" y "Error al guardar, reintentando…".
- Si falla, las celdas del lote quedan marcadas como `pending` (borde punteado y tooltip "No guardado"). Se reintenta con backoff exponencial (1 s, 2 s, 4 s … hasta 30 s), y también ante el evento `online` y ante la siguiente edición.
- `beforeunload` advierte si hay cambios pendientes.
- Los cambios estructurales (filas, meses, subgrupos, renombrar) **no** pasan por la cola. Son peticiones directas que esperan el *flush* de la cola antes de enviarse, para conservar el orden.

---

## R11. Deshacer/rehacer

**Decision**: `lib/columnar-plan/undo-stack.ts` es puro. Cada paso es `{ label, changes: [{ rowId, monthKey, before, after }] }` con un tope de 20, y `push` vacía la pila de rehacer. Deshacer aplica los valores `before` y rehacer los `after`, cada uno como un único lote de autoguardado.

- Después de un cambio estructural (quitar fila, eliminar mes), `pruneUndoStack(stack, existingRowIds, monthRange)` elimina de cada paso los cambios que apuntan a filas o meses inexistentes y descarta los pasos que quedan vacíos (FR-021).
- **Precarga que crea filas**: deshacer restaura solo los valores de celdas. Las filas creadas por la precarga quedan en el plan con montos en 0, porque crear filas es estructural y no se deshace. Se avisa en la vista previa ("Se crearán N filas nuevas; deshacer no las elimina").
- Atajos: Ctrl/Cmd+Z y Ctrl/Cmd+Shift+Z cuando el foco está en la grilla y no hay una celda en edición (en edición, Ctrl+Z pertenece al input).

---

## R12. Precarga: fuentes y mapeo

**Decision**: el servidor entrega la fuente normalizada y el cliente calcula el mapeo (función pura) para la vista previa.

- `GET /api/columnar-plans/[id]/preload-source?type=simulation&sourceId=<int>` devuelve `{ categories: [{ categoryId, categoryName, amount }], incomes: [{ name, amount }] }`. El monto de cada categoría es `efectivo + credito − ahorro_efectivo − ahorro_credito` desde `simulation_budgets`. Si el resultado es negativo, se recorta a 0 y se reporta en `warnings`. Los ingresos vienen de `simulation_incomes.description`.
- `…?type=period&sourceId=<uuid>` toma `budgets` sumados por categoría (todos los `payment_method`) e `incomes` del periodo agrupados por `description`.
- `lib/columnar-plan/preload-mapping.ts` (puro) normaliza los nombres con `normalizeName(s) = s.trim().replace(/\s+/g,' ').toLocaleLowerCase('es')`, la misma función que valida la unicidad de nombres (FR-002a). Empareja los ingresos con las filas de Ingresos (sumando los repetidos en el origen) y las categorías con las filas de Gastos por `category_id`. Marca "fila nueva" y "(oculta)", soporta "Agrupar todo en Ingreso principal" y genera `changes` según el modo `replace | fillEmpty`.
- "Otro mes del mismo plan" y "Duplicar mes" no llaman al servidor: copian las celdas en memoria (todas las filas, incluidas ocultas, FR-007a).
- **SC-006**: el flujo de precarga son 3 acciones (botón "Precargar" → elegir fuente y meses (12 por defecto = todos) → "Aplicar").

---

## R13. "Comparar con real"

**Hechos verificados**: `app/api/dashboard/route.ts` excluye los gastos pendientes con `(e.pending IS NULL OR e.pending = false)`. Las transferencias entre fondos se modelan como `expenses` con `destination_fund_id` no nulo (CLAUDE.md, `app/api/dashboard/funds/route.ts:58`). La consulta por categoría del dashboard no filtra transferencias de forma explícita.

**Decision**: `GET /api/columnar-plans/[id]/actuals` (rango = meses del plan) consulta los periodos con `year * 12 + month` dentro del rango y devuelve por mes `{ periodId, monthKey, incomeTotal, categories: [{ categoryId, budget, spent }] }`:

- `budget = SUM(budgets.expected_amount)` de todos los métodos de pago.
- `spent = SUM(expenses.amount)` con `payment_method` cualquiera (efectivo + crédito + débito), `pending` falso o nulo **y `destination_fund_id IS NULL`** (excluye transferencias, como pide la spec).
- `incomeTotal = SUM(incomes.amount)` del periodo.

Los meses sin periodo no aparecen en la respuesta y el cliente muestra solo el simulado (US6-AS2). Si hubiera más de un periodo con el mismo mes y año, se suman y se devuelve `warnings`.

**Resuelto en /speckit-analyze**: FR-027 ya no dice "misma definición que el dashboard". Fija la definición explícita (todos los métodos de pago, sin pendientes y sin transferencias) y acepta que el número difiera del dashboard por categoría justo en las transferencias. La UI lo aclara con un tooltip; el dashboard no se modifica.

---

## R14. Categorías "activas" e "inactivas"

**Hecho verificado**: la tabla `categories` **no tiene** columna de estado activo/inactivo. `types/funds.ts` `Category` tampoco; el único `is_active` es de tarjetas de crédito.

**Decision**: "categoría activa" = toda categoría existente. Al crear un plan se incluyen todas las categorías (menos las excluidas si se copia la estructura con datos locales). El edge case "categoría inactiva/oculta en la app" no aplica hoy. "Agregar categoría" ofrece las categorías que no están en el plan. No se agrega una columna nueva a `categories` (fuera de alcance).

---

## R15. Categoría eliminada en la app

**Decision**: `columnar_plan_rows.category_id` es `REFERENCES categories(id) ON DELETE SET NULL` (no `CASCADE`, como sí hacen `simulation_budgets` y `subgroup_categories`). La fila guarda `name` como instantánea. Cada `GET /api/columnar-plans/[id]` ejecuta primero una sentencia barata que sincroniza la instantánea con el nombre actual (`UPDATE … FROM categories WHERE r.name <> c.name`). Cuando la categoría se elimina, el nombre queda congelado en el último leído y la fila se marca "categoría eliminada" (`section = 'expense' AND category_id IS NULL`). Conserva sus montos y sigue sumando salvo que se oculte.

---

## R16. Copiar estructura desde simulación (FR-009a)

**Hechos verificados**: los subgrupos de simulación están en `simulation_subgroups` + `subgroup_categories` (servidor). El orden de categorías y las exclusiones están en `localStorage` con las claves `simulation_${id}_category_order` y `simulation_${id}_excluded_categories` (`components/simulation-budget-form.tsx:403,464`).

**Decision**: el diálogo "Crear plan" lee esas dos claves en el cliente (con `try/catch`) y las envía en el body (`localStructure: { categoryOrder?: string[], excludedCategoryIds?: string[] } | null`). El servidor copia los subgrupos (nombre y `display_order`) y sus asignaciones de categorías, y aplica el orden y las exclusiones recibidos. Si `localStructure` es nulo, usa orden alfabético y responde `warnings: ['LOCAL_STRUCTURE_MISSING']`, que el cliente muestra como aviso. No se copian montos.

---

## R17. Navegación y ubicación

**Decision**: las rutas son `app/simular-columnar/page.tsx` (lista o estado vacío) y `app/simular-columnar/[id]/page.tsx` (grilla; "Plan no encontrado" si `GET` devuelve 404). Se agrega "Plan columnar" (`/simular-columnar`) justo después de `/simular` en **ambos** sidebars: en `components/app-sidebar.tsx` como un `<SidebarMenuItem>` en JSX (no usa arreglo de ítems) y en `components/tabs/tab-aware-sidebar.tsx` como `{ path: '/simular-columnar', title: 'Plan columnar', icon }` en `menuItems`, con su rama `startsWith('/simular-columnar/')` en `isActive` de ambos. `'/simular'` usa `startsWith('/simular/')`, así que no colisiona. Se agrega un enlace "Plan columnar (multi-mes)" en el encabezado de `/simular`. Las URL por plan funcionan con `TabProvider` y split-view (`?_layout=panel`), igual que `/simular/[id]`.

---

## R18. Migración

**Decision**: `scripts/create-columnar-plans-migration.sql`, `scripts/rollback-columnar-plans.sql`, `scripts/columnar-plans-migration-README.md` y `app/api/migrate-columnar-plans/route.ts` (`POST` idempotente con `CREATE TABLE IF NOT EXISTS` / `CREATE INDEX IF NOT EXISTS`; `GET` devuelve 405, como `migrate-simulation-subgroups`). Requiere `pgcrypto`/`gen_random_uuid()`, que ya se usa en el esquema (`setup-db`). Los tipos van en `types/columnar-plan.ts`. Ver data-model.md.
