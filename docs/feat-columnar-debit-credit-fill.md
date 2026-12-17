# Plan columnar: Débito/Crédito, precarga de gastos reales y tirador de relleno

**Branch**: `franktique/feat/cargar-columna-duplicar` · **Ruta**: `/simular-columnar` · **Spec**: `specs/005-columnar-debit-credit-fill/`
**Base**: [feat-simulacion-columnar.md](./feat-simulacion-columnar.md)

## Resumen

1. Cada mes de las filas de **Gastos** se divide en dos subcolumnas, **Débito** y **Crédito**. El total del mes es la suma de ambas.
2. La precarga tiene una fuente nueva, **"Gastos reales de un periodo"** (`period_actuals`), que trae el gasto real separado en débito y crédito.
3. Un **tirador de relleno** (cuadrito en la esquina inferior derecha de la selección) copia hacia la derecha arrastrando, con alternativa de teclado.

## Decisiones

| Tema                   | Decisión                                                                                                                                                                                                                                                             |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Filas que se dividen   | Solo **Gastos** (`section = 'expense'`). Ingresos y Ahorros siguen con una sola columna por mes y guardan su valor como `debit`. Predicado único: `isSplitRow` en `lib/columnar-plan/cell-key.ts`.                                                                   |
| Neto y Saldo acumulado | Solo restan el **débito**: `net = ingresos − gastos débito − ahorros`, igual que `/simular`, donde el crédito no reduce el saldo del mes. La fila de sección Gastos y el Total anual siguen mostrando débito + crédito.                                              |
| Control "Solo total"   | Existe un conmutador **Débito/Crédito ∣ Solo total**. Se guarda en `columnar_plans.view_state.paymentView` (`'split' \| 'total'`), igual que el estado de colapso, sin incrementar `revision`. En "Solo total" las celdas de gasto son de solo lectura (enfocables). |
| Equivalencias          | Débito = `cash` + `debit`; Crédito = `credit` (`budgets.payment_method`, `expenses.payment_method`). En simulaciones: Débito = `efectivo_amount − ahorro_efectivo_amount`, Crédito = `credito_amount − ahorro_credito_amount`.                                       |

## Datos

`columnar_plan_cells` gana `payment_type VARCHAR(6) NOT NULL DEFAULT 'debit'` con `CHECK (payment_type IN ('debit','credit'))`, y la PK pasa a `(row_id, month_key, payment_type)`. Las celdas existentes quedan en `'debit'`. Almacenamiento disperso: `amount = 0` borra la celda.

- Clave de celda en cliente: `cellKey(rowId, monthKey, paymentType)` → `rowId:monthKey:paymentType`; `parseCellKey` la descompone; `domCellId` genera el `data-cell`. Ningún módulo de producción arma la clave con un literal (auditado con grep).
- `PUT …/cells` acepta `paymentType` por cambio; un cambio de crédito sobre una fila que no es de gasto se descarta y se cuenta en `skipped`.
- `POST …/months` (`duplicateToNext`) y duplicar/limpiar mes copian o borran ambos tipos de pago.

### Migración y rollback

```bash
# Login y cookie de sesión: ver docs/fix-protect-routes.md
curl -b /tmp/sesion -X POST http://localhost:3000/api/migrate-columnar-payment-split
```

- Idempotente. Responde `{ success, message, cells: { debit, credit } }` con los conteos posteriores. `GET` devuelve 405.
- Archivos: `scripts/create-columnar-payment-split-migration.sql`, `scripts/rollback-columnar-payment-split.sql`, `scripts/columnar-payment-split-migration-README.md`.
- Requiere haber corrido antes `migrate-columnar-plans`; esa migración no se modifica.
- **Rollback**: pliega el crédito en el débito (`debit = LEAST(debit + credit, 999999999999)`), borra las filas de crédito, quita la PK de 3 columnas, elimina la columna y restaura `PRIMARY KEY (row_id, month_key)`. **Consecuencia**: después del rollback el crédito cuenta como débito, así que el Neto y el Saldo acumulado cambian.

## Precarga desde gastos reales

- `preloadSourceQuerySchema` y `GET …/preload-source` aceptan `type: 'period_actuals'`.
- El criterio de gasto real se comparte con "Comparar con real" en un helper (`lib/columnar-plan/actual-amounts.ts`): todos los métodos de pago, sin `pending` y sin transferencias (`destination_fund_id IS NULL`).
- Devuelve débito y crédito por separado; los ingresos salen de `incomes` del periodo, como antes.
- La opción anterior se renombró a **"Presupuesto de un periodo"**.
- Desde/Hasta, modo (Reemplazar / Solo vacías), vista previa y creación de filas nuevas funcionan igual que con las otras fuentes.

## Tirador de relleno

- Lógica pura en `lib/columnar-plan/fill-actions.ts` (`fillSourcesFromSelection`, `resolveDropMonth`, `planFill`); posiciones horizontales en `lib/columnar-plan/grid-positions.ts`.
- Interacción en `hooks/use-columnar-fill-drag.ts` y `components/columnar-plan/fill-handle.tsx`, con **pointer events nativos** (sin dependencias).
- Funciona para una celda, un rango de filas de una subcolumna y un mes completo (seleccionado desde el encabezado: todas las filas visibles, ambas subcolumnas).
- Si el origen es Débito o Crédito, solo se rellena esa subcolumna. Una fila que no se divide copia su único valor.
- Durante el arrastre se resalta el rango destino (`data-fill-target`) y un tooltip muestra "Hasta: <mes>".
- Salta filas ocultas, colapsadas y de totales, igual que el pegado. Los meses de años colapsados sí se rellenan; el resultado informa "N celdas rellenadas · M en años colapsados".
- Todo el arrastre es **un solo paso** de deshacer y pasa por el autosave existente. Si nada cambia, no se crea paso.
- El valor 0 del origen también se copia. Con varias columnas seleccionadas, la columna más a la derecha de cada fila/subcolumna es el origen; no se repite el patrón.

## Teclado

| Teclas                                 | Efecto                                                                                               |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| ← / →                                  | Posición anterior / siguiente (Débito, Crédito, mes). En filas que no se dividen salta al mes vecino |
| ↑ / ↓                                  | Misma posición en la fila vecina                                                                     |
| Shift + flechas                        | Extiende la selección                                                                                |
| Shift + clic                           | Selecciona un rango                                                                                  |
| Enter / F2 / un dígito                 | Edita la celda                                                                                       |
| Enter                                  | Confirma y baja                                                                                      |
| Shift + Enter                          | Confirma y sube                                                                                      |
| Tab / Shift + Tab                      | Confirma y mueve a la derecha / izquierda                                                            |
| Esc                                    | Cancela la edición                                                                                   |
| Supr / Retroceso                       | Pone la selección en 0                                                                               |
| Ctrl + V / ⌘ + V                       | Pega un bloque desde Excel (se mapea a las subcolumnas visibles)                                     |
| Ctrl + Z / ⌘ + Z                       | Deshace                                                                                              |
| Ctrl + Shift + Z / ⌘ + Shift + Z       | Rehace                                                                                               |
| **Ctrl + Shift + → / ⌘ + Shift + →**   | Rellena la selección (celda, rango o mes) hasta el último mes. Tiene prioridad sobre Shift + →       |
| Esc (durante el arrastre)              | Cancela el relleno                                                                                   |
| Esc (con un mes seleccionado)          | Quita la selección del mes                                                                           |
| Enter / Espacio en "Seleccionar <mes>" | Selecciona el mes completo                                                                           |

La lista también está en el botón **"Atajos de teclado"** de la barra (`components/columnar-plan/keyboard-shortcuts-help.tsx`).

## Acciones existentes

Rellenar hacia la derecha, Copiar a los meses e Incremento % operan sobre la subcolumna de la celda origen (en "Solo total", sobre ambas); los diálogos muestran "Subcolumna: Débito/Crédito/Ambas". Duplicar mes y Limpiar mes tratan ambas. Comparar con real y Exportar a Excel muestran débito y crédito por separado.

## Recortes y limitaciones conocidas

- El tirador no funciona con toque; en pantallas < 768 px no se muestra.
- No hay reconocimiento de series estilo Excel (1, 2, 3 → 4, 5, 6): siempre se copia el valor.
- Deshacer una precarga no elimina las filas creadas por ella.
- El promedio se redondea por serie: Débito + Crédito puede diferir del Promedio total en un peso.
- Las pruebas E2E (Playwright + axe) y la suite de persistencia sin `TEST_DATABASE_URL` quedan pendientes (O1): no hay Playwright ni axe instalados.
