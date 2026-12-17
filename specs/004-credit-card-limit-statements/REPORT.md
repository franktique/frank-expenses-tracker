# Reporte final: cupo, extractos y auditoría de tarjetas en Seguimiento de Deudas

Rama `franktique/feat/imporve-credit-card`. Código final en `2de8bb8` más el arreglo de lint `ee5f7bd`. Spec: [spec.md](./spec.md).

## Funcionalidad implementada

En `/seguimiento-deudas` → pestaña **Tarjetas**:

- **Cupo y cupo disponible (US1).**
  - Cada tarjeta muestra el cupo total, el saldo actual, el cupo disponible (cupo − saldo) y una barra de "% usado".
  - El saldo actual dice de dónde sale: el extracto más reciente (con su fecha de corte) o, si no hay extracto, la suma de las deudas.
  - Si hay sobrecupo, el disponible se muestra negativo y aparece una alerta.
  - Sin cupo registrado, la tarjeta muestra "Sin cupo registrado".
  - Si las deudas y el extracto no coinciden, se muestra la diferencia solo como información. Un extracto nunca modifica las deudas.
  - El cupo se edita en línea desde la tarjeta o en el formulario de `/tarjetas-credito`. Se aceptan enteros ≥ 0 con puntos de miles; vacío o 0 equivale a "sin cupo".
  - La pestaña muestra todas las tarjetas activas, tengan o no deudas. Las inactivas solo aparecen si tienen deudas o extractos.
- **Extractos por tarjeta (US2).**
  - El botón "Extractos (N)" abre un panel lateral, a pantalla completa en el teléfono.
  - Desde el panel se suben varios PDF (Nu, Falabella CMR, Davivienda), con un extracto por tarjeta y fecha de corte, ubicado en el mes de su fecha límite.
  - La pestaña **Detalle de pago** muestra el pago total, el mínimo, la fecha límite, el saldo total y el desglose: compras, cuotas diferidas con cuota n/m y saldo pendiente, intereses, seguros, cargos, abonos y devoluciones.
  - Si el PDF es de otra tarjeta, el sistema avisa y pide confirmar antes de guardarlo.
  - Al eliminar un extracto, se advierte que también se borra en Conciliación.
- **Gastos y presupuesto (US3).**
  - Cada movimiento del extracto se muestra con el gasto con el que se emparejó, si lo hay.
  - Se listan aparte los gastos registrados que no aparecen en el extracto.
  - Una sección compara el pago total y el mínimo con lo presupuestado y lo pagado en la categoría de pago, en el mes de la fecha límite. Suma los extractos que comparten periodo y categoría, y muestra "sin periodo" si ese mes no existe en la app.
- **Auditoría (US4).**
  - Cada movimiento recibe un veredicto: cuadra, tarjeta incorrecta, **tipo de pago incorrecto** (veredicto nuevo `wrong_payment_method`), valor distinto, sin registrar, sospechoso, cargo del banco, abono o devolución.
  - Las correcciones disponibles son: mover a esta tarjeta, cambiar a crédito con esta tarjeta, corregir valor, registrar gasto prellenado, ignorar, reclamar al banco, "Dejar así" y "Borrar el repetido".
  - Todas piden confirmación y se pueden deshacer.
  - Las correcciones aplicadas se guardan en `card_statement_fixes`, y un resumen cuenta las que cuadran, las inconsistencias por tipo y las resueltas.
- **Reutilización de Conciliación de extractos.**
  - Se usan las mismas tablas, lectores, emparejamiento y decisiones.
  - La lógica de acciones se extrajo a `use-finding-actions.tsx`. Una prueba que fija el comportamiento actual garantiza que Conciliación no cambió a la vista.
- **Migraciones.**
  - `POST /api/migrate-credit-card-limit` agrega la columna `credit_cards.credit_limit`.
  - `POST /api/migrate-card-statements` agrega la tabla `card_statement_fixes`.
  - Si la columna no existe, las rutas de tarjetas siguen funcionando sin cupo, y en la vista aparece el botón "Preparar cupo y extractos".

## Recortes frente a la descripción original

| Recorte | Motivo |
|---|---|
| El saldo actual no se ajusta por compras o pagos posteriores al corte | Clarificación Q1: un pago no siempre se puede atribuir a una tarjeta cuando varias comparten categoría de pago |
| No hay ingreso manual de extractos | Clarificación: solo se cargan PDF de bancos soportados |
| No se agregan bancos nuevos (solo Nu, Falabella CMR y Davivienda) | Supuesto de la spec: los mismos bancos que Conciliación |
| No se leen PDF escaneados ni en otra moneda | Mismo límite que Conciliación |
| Un extracto no modifica las deudas | Prohibido explícitamente por FR-017a |
| "Periodo anterior" se interpreta como los gastos dentro del rango de fechas del extracto, no como el periodo presupuestal previo | Clarificación Q2: así funciona Conciliación |
| Sin saldo impreso, el saldo total se calcula como pago mínimo impreso + saldos de cuotas diferidas, no como "pago total + diferidos" | Análisis (R1): sumar el pago total contaría dos veces lo diferido. Falta verificarlo con PDF reales (T069) |
| Las correcciones hechas desde Conciliación no quedan registradas como "resueltas" en la auditoría (el "viceversa" de FR-023) | Hacerlo exigía modificar la prueba que fija el comportamiento de Conciliación. Lo resuelto en el panel sí aparece resuelto en Conciliación |
| Cuando un extracto no cuadra, el panel solo da un aviso general, sin decir qué total falla (FR-011) | White Vision lo dejó como detalle de presentación |
| "Borrar el repetido" se deshace recreando el gasto, que queda con otro id | Es la única forma de deshacer sin agregar SQL nuevo que mueva fondos |

No se sustituyó ninguna capacidad por una opción más simple (principio VI). La descripción no pide IA y la lectura de PDF es determinista.

## Puerta de calidad

**Última corrida completa:** corrida 2, sobre `ee5f7bd`, en rojo. Evidencia en `gates/run-2.txt` y `gates/last.json`.

| Parte | Resultado |
|---|---|
| Lint y formato | Rojo. La rama no agrega errores. Solo quedan los 12 de prettier en `components/categories-view.tsx`, que también tiene `main` (la rama solo agregó una línea), y el formato de 173 archivos fuera de la feature |
| Tipos | 92 errores en fuentes, idénticos a la línea base y a `main`. Ninguno en archivos de la rama. El resumen de `check.mjs` muestra 111 porque cuenta 19 de `.next/types` generados por Next |
| Unitarias | Rojo. Las mismas 30 suites y 199 pruebas que fallan desde antes, fuera de la feature: módulos inexistentes como `@/lib/source-fund-validation`, `fund-filter` y `funds/[id]/recalculate`, `ResizeObserver` en jsdom, auth-context y vistas de proyección. Las suites de la feature pasan: 466/466 pruebas en la revisión de White Vision |
| Integración de rutas | Verde: 14/14 suites y 158/158 pruebas |
| Integración de persistencia | Rojo, no corrió: `TEST_DATABASE_URL is not set` (O1). Las pruebas están escritas y fallan, no se saltan |
| Build | Verde |
| Navegador (e2e) | No corrió: falta Playwright, `tests/e2e/` no existe (O1) |

- **Corrida 1** (`2de8bb8`): roja. Su único fallo propio de la rama era `debt-tracking-main.tsx:379` (`react/no-unescaped-entities`), corregido en `ee5f7bd`.
- **Corridas cortas posteriores:** ninguna.
- **Commits sin corrida completa:** después de `ee5f7bd` solo hay commits de documentación (`55b7125` con la corrida 2 y `95742b3` con la revisión de interfaz) y este reporte. No hubo cambios de código sin corrida.
- **Tareas de puerta (T070–T075):** no se marcaron en `tasks.md`, porque la puerta no quedó en verde. T071 (tipos) y la parte de build de T074 se cumplen.

## Pruebas intermitentes

Ninguna. Jocasta repitió las pruebas que fallaron en las dos corridas y obtuvo los mismos fallos.

## Smoke

**0 de 0 escenarios.** Dum-E quedó bloqueado por el entorno: el worktree no tiene `.env.local` (`DATABASE_URL_NEW`, `SESSION_SECRET`, `FRANK_PWD`), así que la aplicación no arranca con base de datos ni login. No se copiaron credenciales de otro checkout. No hay carpeta `smoke-tests/`.

## Revisión de interfaz (Heimdall)

**Sin veredicto**, por el mismo bloqueo de entorno. No hay hallazgos ni capturas. El motivo quedó en `ui-review/findings.md`.

## Tareas manuales del usuario (White Vision)

1. **O1:** aprobar las dependencias de desarrollo `@playwright/test` y `@axe-core/playwright`, y dar un `TEST_DATABASE_URL` que apunte a una rama de Neon solo para pruebas.
2. **O2 / T069:** subir un PDF real de Davivienda y otro de Falabella CMR, sin commitearlos, y verificar tres cosas:
   - que el saldo total del panel coincida con el impreso;
   - que el cálculo de respaldo quede cerca del "Pago total" impreso;
   - que el saldo de cada cuota diferida sea el que queda después de la cuota del mes.
3. **Migraciones** en cada entorno, antes de usar la feature: `POST /api/migrate-credit-card-limit` y `POST /api/migrate-card-statements`.
4. Dar un `.env.local`, apuntando a una base de pruebas, para que se puedan correr el smoke y la revisión de interfaz.

## Riesgos abiertos

- **Sin pruebas de navegador** en escritorio ni a 360 px, y sin revisión axe (T005, T030, T042, T052, T061 y la parte e2e de T074), por O1. SC-001, SC-003 y FR-007b (teléfono) solo los cubren esas pruebas.
- **Sin pruebas de persistencia contra base real** (`tests/integration/credit-card-statements/*.int.test.ts`), por O1. No está verificado en una base real:
  - el CHECK de `credit_limit`;
  - la unicidad de extractos;
  - el flujo de presupuesto;
  - el registro de correcciones.
- **Sin smoke ni revisión de interfaz en vivo**, por falta de `.env.local`. Nadie ha visto la UI funcionando con datos.
- **Saldo total de Davivienda y Falabella** sin verificar con PDF reales (O2). Las etiquetas que se buscan se infirieron, no se comprobaron.
- **Orden de despliegue:** hay que correr las migraciones. Las rutas de tarjetas toleran que falte la columna, pero el cupo y los extractos no funcionan hasta migrar.
- **Fallos que ya existían en la puerta** (30 suites unitarias, formato de 173 archivos, `categories-view.tsx`) y que se dejaron como estaban. `credit-card-selector.test.tsx`, que la rama tocó solo en un fixture, falla por `ResizeObserver`. Jarvis lo confirmó en `main`; Jocasta no lo volvió a verificar.
- **Archivos compartidos tocados**, con su motivo:
  - `types/credit-cards.ts`, `app/api/credit-cards/*` y `components/credit-cards-view.tsx`: el cupo.
  - `components/categories-view.tsx` y `components/expenses-view.tsx`: una línea `credit_limit: null` cada uno, porque si no, no compilan.
  - Módulos de Conciliación (`lib/card-statements/*`, `components/card-statements/*`): el veredicto nuevo, el hook extraído y el saldo total.
  - `package.json` (solo el valor de `test:integration`), `scripts/check.mjs` y `jest.integration.config.js`: el runner de pruebas.
  - `lib/__tests__/session.test.ts`: casos de las rutas nuevas.
  - `.specify/integrations/claude.manifest.json`: solo la fecha de instalación, del commit inicial.
