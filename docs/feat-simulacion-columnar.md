# Plan columnar (simulación multi-mes)

**Branch**: `feat/simulacion-columnar` · **Ruta**: `/simular-columnar` · **Spec**: `specs/001-simulacion-columnar/` (spec, plan, research, data-model, contracts, quickstart, tasks)
**Estado**: US1–US7 implementadas (326 tests de columnar en verde). Faltan verificaciones manuales (ver al final).
**Ver también**: [Débito/Crédito, precarga de gastos reales y tirador de relleno](./feat-columnar-debit-credit-fill.md)

## Qué es

Una grilla donde las filas son conceptos (Ingresos, Gastos por categoría/subgrupo, Ahorros) y las columnas son meses consecutivos, con totales anuales, Neto, Saldo acumulado, Ahorro acumulado y Total disponible + ahorrado. Es independiente de `/simular`: no toca las tablas `simulation_*`; `/simular` solo recibe un enlace "Plan columnar (multi-mes)".

Piezas: `types/columnar-plan.ts`, `lib/columnar-plan/` (módulos puros), `hooks/use-columnar-plan.ts`, `use-columnar-autosave.ts`, `use-columnar-grid-navigation.ts`, `components/columnar-plan/`, `app/simular-columnar/`, `app/api/columnar-plans/`, `app/api/migrate-columnar-plans/` y `scripts/*columnar-plans*`.

## Decisiones (research.md R1–R18)

| # | Decisión |
|---|---|
| R1 | Mes = `monthKey = year*12 + month0` (0–11, igual que `periods.month`). Conversión solo en `lib/columnar-plan/months.ts`; prohibido usar los esquemas 1–12 de `types/funds.ts`. |
| R2 | Un único `PUT /api/columnar-plans/[id]/cells` por lote, atómico con una sola sentencia SQL de CTEs (el cliente `sql` no tiene transacciones). Almacenamiento disperso: `amount = 0` borra la celda. Cambios inválidos se ignoran y se cuentan en `skipped`. |
| R3 | Excel: `generateColumnarPlanExcel` en `lib/excel-export-utils.ts` sobre un modelo puro (`export-model.ts`) que usa el mismo motor que la pantalla. Valores, no fórmulas; todo expandido; sin endpoint. |
| R4 | Estado de colapso en `columnar_plans.view_state` (JSONB), vía `PATCH`, con debounce de 500 ms; no incrementa `revision`. |
| R5 | Concurrencia: última escritura gana por celda, con `revision` + `baseRevision`, aviso `conflict` y `BroadcastChannel`. Ver abajo. |
| R6 | Parser único de montos (`paste-parse.ts`): el punto con grupos de 3 dígitos es miles; una sola coma es decimal (`"1,500"` = 1,5). Más de 2 decimales significativos es inválido. |
| R7 | SC-007: `firstNegativeMonthKey`, `data-negative`, `data-first-negative` y chip `first-negative-indicator`. |
| R8 | Centavos enteros en cliente, strings decimales en la API, agregados en `bigint`; promedio redondeado al peso, alejándose de cero en la mitad, solo para mostrar. |
| R9 | Sin virtualización en v1 (ver medición abajo). |
| R10 | Autoguardado con cola por celda, debounce de 400 ms, reintento con backoff y `beforeunload`. |
| R11 | Deshacer/rehacer: pila de 20 pasos en memoria por instancia; `pruneUndoStack` tras cambios estructurales. |
| R12 | Precarga: el servidor normaliza la fuente, el cliente calcula el mapeo (`preload-mapping.ts`); modos `replace` / `fillEmpty`. |
| R13 | "Comparar con real": `GET …/actuals`; gasto = todos los métodos de pago, sin pendientes y sin transferencias (`destination_fund_id IS NULL`). Puede diferir del dashboard por categoría. |
| R14 | No existe categoría inactiva; "activa" = existente. |
| R15 | `category_id` con `ON DELETE SET NULL`; la fila conserva el nombre y se marca "categoría eliminada". |
| R16 | Copiar estructura: el cliente envía orden y exclusiones leídos de `localStorage`; sin ellos, orden alfabético y aviso `LOCAL_STRUCTURE_MISSING`. |
| R17 | Rutas `/simular-columnar` y `/simular-columnar/[id]`; ítem en ambos sidebars, justo debajo de "Simular". |
| R18 | Migración idempotente `POST /api/migrate-columnar-plans` (+ SQL, rollback y README en `scripts/`). |

## Decisión adicional: signo de la diferencia

En "Comparar con real", `diff = simulado − presupuesto real` (`lib/columnar-plan/compare.ts`). Positivo = el simulado supera al presupuesto real (se pinta ámbar); negativo = queda por debajo (esmeralda). El gasto real es solo referencia y no entra en la diferencia.

## Contrato de montos

- Cliente: centavos enteros (`number`); agregados en `bigint`.
- API: strings decimales que cumplen `^\d{1,12}(\.\d{1,2})?$`; máximo 999 999 999 999; negativos solo en Ahorros ([retiros](./feat-columnar-saving-withdrawals.md)); `"0"` borra la celda; hasta 24 000 cambios por lote.
- Entrada del usuario: siempre por `parsePastedAmount` (pegado y edición de celda).
- Salida: `Intl.NumberFormat('es-CO', COP)` sin decimales si el monto es entero.
- Promedio y "Total anual/Total" de filas de saldo siguen R8: el promedio nunca alimenta otro total; las filas de saldo muestran el valor al cierre y no tienen promedio.

## Concurrencia

Gana la última escritura por celda. Cada escritura envía `baseRevision`; si no coincide con la del servidor, la respuesta trae `conflict: true` y se muestra `conflict-banner` con **Recargar**, que vuelve a pedir el plan y vacía la pila de deshacer. En el mismo navegador, `BroadcastChannel('columnar-plan')` avisa a otras instancias (pestañas o split-view) sin esperar a su próxima escritura; sin `BroadcastChannel` se degrada al aviso por escritura. Offline: las celdas quedan `data-pending`, se muestra "Error al guardar, reintentando…" y se reintenta con backoff y al evento `online`. `view_state` no usa `revision`.

## Limitaciones conocidas

1. Deshacer una precarga restaura solo los valores; las filas nuevas creadas por la precarga quedan en el plan con montos en 0 (la vista previa lo avisa).
2. Deshacer puede sobrescribir cambios hechos desde otra pestaña o ventana (la pila es por instancia y el aviso de conflicto no la invalida hasta recargar).
3. "Comparar con real" puede diferir del dashboard por categoría porque excluye transferencias.
4. La estructura local de `/simular` (orden y exclusiones) solo se copia si existe en el navegador actual.
5. Móvil (< 768 px): sin pegado de bloques, selección de rangos ni atajos de teclado (por diseño, FR-021a).
6. Sin transacciones de BD: las operaciones multi-tabla dependen de una sola sentencia con CTEs.

## Rendimiento (R9, T064)

Medido con un benchmark Jest/jsdom (`components/columnar-plan/__tests__/columnar-grid-perf.test.tsx`): 60 meses × 80 filas, edición con `computePlanTotals` + re-render. Rango observado 74–105 ms (mediana ≈ 90 ms) < 200 ms, por lo que **no se agregó `@tanstack/react-virtual`**. jsdom no mide layout ni pintado: el Profiler y la fluidez de desplazamiento quedan como verificación manual.

## Revisión móvil (T109, por lectura de código)

La grilla es única, sin vista alternativa. La columna de concepto es sticky con `min-w-[10rem]` (14 rem desde `md`). Cada fila tiene el menú "⋯" (`row-actions-menu.tsx`) con Rellenar hacia la derecha, Copiar a los meses…, Incremento %… y Duplicar mes…. El pegado y los atajos son handlers de teclado/portapapeles de `use-columnar-grid-navigation.ts`, sin equivalente táctil. La edición celda a celda es por toque. Precarga, comparación y exportación están en la barra de herramientas. **No se verificó en un viewport real.**

## Auditoría (T111)

- SQL: ningún uso de `` sql`` `` vacío ni composición de fragmentos en `app/api/columnar-plans`, `app/api/migrate-columnar-plans` ni `lib/columnar-plan`. La única condición opcional (`pending IS NULL OR …`) es una condición fija del SQL, no un fragmento.
- Ningún módulo de columnar importa `types/funds.ts` (solo un comentario en `types/columnar-plan.ts` lo menciona).
- `/simular` solo cambia por el enlace en `app/simular/page.tsx`; ningún módulo de `lib/columnar-plan` ni `app/api/columnar-plans` escribe en `simulation_*`: solo `preload-source` y `route.ts` (crear plan, copiar estructura) las **leen**.

## Resultados de la fase de pulido

- Tests de columnar: 32 suites, 326 tests en verde.
- `pnpm lint` y `npx tsc --noEmit` fallan por errores **preexistentes ajenos** a columnar (p. ej. `lib/debt-tracking-calculations.ts`, `lib/payment-calendar-utils.ts`, `lib/memory-management.ts`, `types/__tests__/*`, y los de `generateSimulationExcel` en `lib/excel-export-utils.ts` líneas ~97 y ~102, que no se tocan por indicación). No hay errores de lint ni de tipos en archivos de columnar, y `prettier --check` pasa sobre ellos.
- Los criterios SC-001…SC-007 están cubiertos por tests automáticos donde es posible (SC-002 con el benchmark, SC-004 con el builder de exportación, SC-005 con autoguardado, SC-007 con motor y componente); su recorrido manual completo queda pendiente.

## Verificaciones manuales pendientes

Ninguna requiere BD local en este entorno; todas la necesitan para ejecutarse:

- **T006**: ejecutar `curl -X POST http://localhost:3000/api/migrate-columnar-plans` y comprobar las tablas.
- **T085**: quickstart §6 con una simulación real y un periodo real en modo "Solo celdas vacías".
- **T094**: quickstart §7, que presupuesto y gasto real caigan en el mismo mes que el dashboard.
- **T104**: quickstart §8 (duplicar, exportar, borrar).
- **T064 (Profiler)**: medición con React DevTools y desplazamiento fluido (SC-002/SC-003).
- **T109**: revisión visual en < 768 px.
- **T110**: quickstart §9 en navegador (dos pestañas, split-view, offline).
- **T112**: recorrido §1–§9 y marcado de SC-001…SC-007 con datos reales.

## Desviaciones

- T107/T108: se ejecutaron los tests de columnar y `lint`/`tsc`; no se corrigió nada ajeno a columnar ni se ejecutó `pnpm check:changed`.
