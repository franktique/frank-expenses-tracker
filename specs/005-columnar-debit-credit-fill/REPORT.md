# Reporte final: Plan columnar con Débito/Crédito, precarga desde gastos reales y tirador de relleno

**Rama**: `franktique/feat/cargar-columna-duplicar` · **Feature**: `specs/005-columnar-debit-credit-fill/` · **Diseño**: `docs/feat-columnar-debit-credit-fill.md`
**Diff contra `main`**: 110 archivos, +11 770 / −1 045 (commits `a2e2230` … `89205df`)

## Funcionalidad implementada

### 1. Débito / Crédito por mes
- Migración idempotente: `columnar_plan_cells.payment_type` (`'debit' | 'credit'`) entra en la PK; las celdas existentes quedan en Débito (`DEFAULT 'debit'`). Archivos: `scripts/create-columnar-payment-split-migration.sql`, `scripts/rollback-columnar-payment-split.sql` (suma el Crédito al Débito para no perder montos), README y `POST /api/migrate-columnar-payment-split`.
- Una sola definición de la clave de celda (`lib/columnar-plan/cell-key.ts`, `rowId:monthKey:paymentType`) que usan celdas, pegado, deshacer, autosave, comparación y exportación.
- Modelo de posiciones (`lib/columnar-plan/grid-positions.ts`): dos posiciones por mes; separa celdas enfocables de editables.
- Grilla con encabezado de 3 niveles (mes → Débito/Crédito), celda que ocupa ambas subcolumnas en Ingresos y Ahorros, columnas Débito/Crédito/Total de solo lectura en totales de año, Total y Promedio, y tooltip "Débito X · Crédito Y · Total Z".
- Interruptor "Débito/Crédito" / "Solo total", guardado en `view_state.paymentView`.
- Pegado desde Excel mapeado a las subcolumnas visibles; Rellenar, Copiar a los meses e Incremento % actúan sobre la subcolumna de origen; Duplicar mes y Limpiar mes, sobre ambas.
- "Comparar con real" por subcolumna (presupuesto y gasto real de Débito y de Crédito). Exportación a Excel con Débito, Crédito y Total por mes, año, Total y Promedio.
- Ayuda "Atajos de teclado" en la barra de herramientas.

### 2. Precarga desde gastos reales de un periodo
- Fuente nueva `period_actuals`, "Gastos reales de un periodo"; la anterior se renombró a "Presupuesto de un periodo".
- El criterio de gasto real (todos los métodos de pago, sin pendientes ni transferencias; `credit` → Crédito y lo demás → Débito) vive solo en `lib/columnar-plan/actual-amounts.ts`, que usan `actuals` y `preload-source`. El SQL que antes estaba dentro de la ruta se eliminó.
- En Reemplazar, un 0 borra la celda; en Solo vacías se evalúa cada subcolumna por separado. La vista previa muestra Débito y Crédito y avisa cuántas celdas con valor quedarán en 0.

### 3. Tirador de relleno
- Cuadradito en la esquina inferior derecha de la celda o selección. Arrastre con pointer events nativos (`hooks/use-columnar-fill-drag.ts`), sin dependencias nuevas.
- Durante el arrastre: resaltado del destino, tooltip "Hasta: <mes año>" y auto-scroll en los bordes.
- El origen puede ser una celda, un rango de filas en una subcolumna o un mes completo elegido desde su encabezado ("Seleccionar <mes>").
- Respeta la subcolumna y salta filas ocultas, colapsadas y de totales. Todo el relleno es un solo paso de deshacer y pasa por el autosave.
- Escape cancela el arrastre. Ctrl/⌘+Shift+→ rellena hasta el último mes y está documentado en la ayuda y en el doc de diseño.
- La lógica pura (`fillSourcesFromSelection`, `resolveDropMonth`, `planFill`, `fillToEnd`) está en `lib/columnar-plan/fill-actions.ts`, con tests.

### Decisiones del usuario (preguntas del Cambio 1)
1. Solo se dividen las filas de **Gastos**; Ingresos y Ahorros siguen con una columna por mes.
2. El **Neto** y el **Saldo acumulado** restan solo el **Débito**, como en `/simular`.
3. Hay un interruptor **"Solo total"**, guardado con la vista del plan.

## Recortes frente a la descripción original

| Recorte | Motivo |
|---|---|
| Sin tirador en pantallas táctiles ni de menos de 768 px | En móvil ya no hay selección de rangos ni pegado de bloques; quedan las acciones del menú de fila. |
| El relleno no repite patrones de varios meses (series tipo Excel) | Decidido en clarify: el origen es la celda seleccionada más a la derecha de cada fila y subcolumna. |
| Deshacer una precarga no elimina las filas que esa precarga creó | Limitación que ya existía en el Plan columnar; no cambió. |
| Verificación final 1 y 2 (migración local y recorrido en navegador) | No se pudo hacer: no hay base de datos (ver riesgos). |

## Puerta de calidad

**Última corrida completa**: corrida 1 sobre `03f3aed` (`gates/run-1.txt`, `gates/last.json`). Resultado: **rojo, sin fallos de la feature**.

| Parte | Resultado | Clasificación |
|---|---|---|
| lint (`next lint`, `prettier --check .`) | rojo | Ya existía en `main`: 60+ archivos ajenos a la feature, y `docs/feat-simulacion-columnar.md`, que ya fallaba prettier en `main` (la feature solo le añade un enlace) |
| types (`tsc --noEmit`) | rojo, 92 errores | Ya existía en `main`: coincide línea por línea con la línea base, 0 errores nuevos |
| unit (`jest`) | rojo: 30 suites y 199 tests de 2 442 | Ya existía en `main`: ninguna suite de la feature; al reintentar fallan los mismos, así que no son intermitentes |
| integración, rutas | verde: 23 suites, 293 tests | — |
| integración, persistencia | no corrió | De entorno: falta `TEST_DATABASE_URL` |
| build | verde | — |
| e2e | no corrió | De entorno: Playwright y axe no están aprobados ni instalados |

- **Corridas cortas posteriores**: ninguna. No hubo arreglos tras la corrida 1, porque ningún fallo era de la feature.
- **Commits sin corrida completa**: solo `89205df`, que únicamente agrega los resultados de la puerta, sin código.
- **Pruebas de la feature fuera de la puerta**: 616 tests en 55 suites en verde (scoped, converge). El test de rendimiento de 60 meses × 80 filas tarda 17–29 ms por edición, con umbral de 200 ms.

## Pruebas intermitentes
Ninguna.

## Smoke test (Dum-E)
**0 de 0 escenarios ejecutados: bloqueado.** No hay `.env.local` ni `DATABASE_URL_NEW` en ningún worktree y no hay Postgres local, así que la app no responde ni al login. No se creó `smoke-tests/`.

## Revisión de interfaz (Heimdall)
**Sin veredicto: bloqueado** por el mismo motivo. No hay capturas ni `ui-review/findings.md`. No hay hallazgos abiertos porque no hubo revisión.

## Tareas manuales (White Vision)
1. **T089**: con `.env.local` y `DATABASE_URL_NEW`, correr dos veces `curl -b /tmp/sesion -X POST http://localhost:3000/api/migrate-columnar-payment-split` y confirmar que los planes existentes conservan sus montos en Débito y que Crédito queda en 0.
2. **T090**: recorrido en el navegador según quickstart §2–§4 (`pnpm dev`, password `123`): dividir valores, precargar desde gastos reales, arrastrar el tirador sobre una celda y sobre un mes completo, deshacer y recargar.
3. Correr la suite `tests/integration/columnar-payment-split` con `TEST_DATABASE_URL` (`pnpm exec jest -c jest.integration.config.js`).
4. **T091–T093**: aprobar `@playwright/test` y `@axe-core/playwright` para escribir y correr las e2e (principio II).
5. Evidencia `smoke-tests/` (principio IV), cuando haya base de datos.

## Archivos fuera de la feature
- `lib/excel-export-utils.ts`: solo `generateColumnarPlanExcel`. Total y Promedio ahora salen de `values`, así que se quitaron las dos llamadas sueltas; la exportación sigue incluyendo esas columnas.
- `package.json` (solo argumentos de `test:integration`; sin dependencias ni scripts nuevos), `scripts/check.mjs` y `jest.integration.config.js`.
- `README.md` y `docs/feat-simulacion-columnar.md`: una línea cada uno.
- `hooks/use-row-menu-renderer.tsx` y su test: el menú de fila necesita la subcolumna de origen.
- `components/columnar-plan/__tests__/pointer-event-polyfill.ts`: jsdom no trae `PointerEvent`.
- `tests/integration/columnar-payment-split/` (incluido `helpers.ts`, que importa rutas de otros módulos para armar los planes).
- No se tocaron `context/budget-context.tsx`, `components/ui/*`, `lib/db.ts`, el layout ni los providers.

## Riesgos abiertos
1. **Migración sin probar contra una base real.** No está verificado que los planes existentes conserven sus valores en Débito; solo lo cubren tests con `sql` mockeado y la suite de persistencia, que no corrió.
2. **Sin recorrido en navegador.** El arrastre real (layout, `elementFromPoint`, auto-scroll), el tooltip y la persistencia tras recargar solo se probaron en jsdom con un resolver de columna simulado.
3. **Sin smoke test ni revisión de interfaz**, por falta de base de datos.
4. **e2e sin escribir** (T091–T093) mientras no se aprueben las dependencias, así que no se cumple el principio II (navegador en escritorio y teléfono, con axe).
5. **La puerta no puede quedar en verde** por los fallos de lint, tipos y unit que ya existen en `main`, ajenos a la feature.
6. En `app/api/columnar-plans/[id]/cells/route.ts:29` la clave para eliminar duplicados en el servidor se arma a mano. Funciona bien, pero no usa `cellKey`.
7. El README pide `cp .env.example .env.local`, pero `.env.example` no existe en el repo.
