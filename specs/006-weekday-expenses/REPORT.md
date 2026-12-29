# Reporte: Gastos por día de la semana y calendario del mes

**Rama**: `franktique/feature/gastos-x-dia-semana` | **Código final**: `bcaf8c0` | **Fecha**: 2026-12-29

**Estado**: la función está completa y cumple el encargo. La puerta no está verde: no hay fallos de la rama, pero sí fallos que ya existían en `main`, y las pruebas de navegador automáticas no existen todavía.

## Qué se implementó

Opción de menú "Gastos por día de la semana" (`/dashboard/weekday-expenses`), de solo lectura:

- **7 días**: total y porcentaje de lunes a domingo, con el día de mayor gasto destacado y su gasto más grande. Medida alterna: promedio por ocurrencia.
- **Muchos periodos**: periodos sueltos, un año entero o todos, con un selector por año.
- **Comparar por periodo**: una fila por mes con sus siete días y su día mayor.
- **Calendario**: gasto por fecha, total por día de la semana y cambio de mes.
- **Detalle**: gastos que forman cada día o fecha, de 100 en 100.

Tres rutas `GET` nuevas, sin tablas, migraciones ni dependencias nuevas.

## Recortes frente al encargo

Ninguna capacidad pedida se recortó. Límites: el calendario muestra un mes a la vez y sin promedio, y se consultan 240 periodos como máximo.

## Decisiones que tomé por ti

- Las **transferencias entre fondos no cuentan** como gasto; se avisan para cuadrar con el panel principal, que sí las suma.
- Los **pagos de tarjeta sí cuentan**, igual que en el panel. Si también se registran las compras, ese dinero cuenta dos veces.
- La vista de 7 días usa el periodo del gasto; el calendario, su fecha real. Se avisa cuando difieren.
- Se añadió el promedio, porque un día puede caer cinco veces en un mes.
- Quedan fuera, como sugerencias: filtro "sin gastos fijos", abrir la función en el panel dividido y botón de menú en teléfono.
- Las pruebas usaron un PostgreSQL local fuera del repositorio, porque no había ninguna base configurada.
- SC-005 se cumplió cambiando los nombres accesibles, no escribiendo una excepción.

## Puerta de calidad: corrida final sobre `bcaf8c0`

| Parte | Resultado | Fallos de la rama | Fallos ajenos |
|---|---|---|---|
| Lint y formato | Rojo | 0 | 68 archivos con error de lint, los mismos que en `main`; formato en 66 archivos versionados y 108 copias locales ignoradas por git |
| Tipos | Rojo | 0 | 92 errores, igual que en `main`, más 19 en `.next/types`, generados por el build |
| Unitarias | Rojo | 0 | 30 suites y 199 pruebas de 2 884, las mismas que en `main` (falta el módulo `@/lib/source-fund-validation`) |
| Integración, rutas | Verde | 0 | 26 suites, 319 pruebas |
| Integración, persistencia | Rojo | 0 | 4 suites y 13 pruebas de `credit-card-statements` y `columnar-payment-split`. Fallan igual con el código de `main`. Se corrieron en la base local, no en Neon |
| Build | Verde | 0 | — |
| Navegador (`test:e2e`) | No corrió | — | Playwright y axe sin aprobar |

`.specify/memory/constitution.md` aparece en el diff de la rama y no pasa el formato; tampoco lo pasa en `main`. Pruebas de la función: 388 en 28 suites, en verde. Tras `bcaf8c0` solo hay cambios de documentos.

**Pruebas intermitentes**: ninguna observada. Una prueba podía fallar a medianoche de Colombia; se corrigió fijando el reloj.

## Verificación

- **Smoke**: 12 de 12 escenarios sobre `a7f40d1`. El único que depende de la pantalla se repitió sobre `8421ec8` y pasó. Las rutas no cambiaron después.
- **Interfaz**: **lista**, 0 que bloquean y 0 serios. axe 4.14.1 no encuentra violaciones dentro de la función en reposo.
- **Convergencia**: 30 de 30 requisitos.
- **Velocidad (SC-004)**: 24 periodos y 10 000 gastos, 20 de 20 intentos bajo 2 s en cada acción; máximo 83 ms. Medido con base local: no incluye la red ni el arranque de Neon.

## Detalles menores abiertos

1. **UI-3**: en claro, con el cursor sobre un día, el texto gris baja a 4,34:1 (lo recomendado es 4,5:1).
2. **UI-4**: las casillas de año y de periodo tienen colores distintos, y la de periodo tiene poco contraste.
3. **UI-5**: el anillo de foco del tema claro mide 2,79:1. Es el color de toda la aplicación.
4. **UI-6**: al pulsar "Reintentar" con teclado se pierde el foco.
5. **UI-7**: "250 de 250 gastos" usa un indicador de foco distinto.
6. **UI-8**: si fallan los periodos, la pantalla de error no tiene título.
7. **UI-11**: a 360 px, en algunos meses, el botón del asistente tapa la flecha de los avisos y no se destapa al desplazar. El centro del control funciona.
8. **UI-12**: a 360 px, ese botón pisa 6 px del total del domingo; se libera al desplazar.
9. **README**: dice que cada paso de preparación se puede repetir, pero repetir `update-budget-schema` da error 500.

## Qué no se comprobó

- Pruebas de navegador automáticas (T039–T041): dependen de aprobar las dependencias.
- Lector de pantalla real, Safari, Firefox y un teléfono físico. El arreglo de foco para Safari solo tiene pruebas simuladas.
- Tiempos y comportamiento con Neon y con los datos reales del usuario.
- El mensaje de más de 240 periodos, en un navegador.

## Tareas manuales

1. Decidir si se aprueban `@playwright/test` y `@axe-core/playwright` (T039–T041).
2. Abrir la función con datos reales y mirar cifras y tiempos. No hay migraciones ni variables que aplicar.
3. Revisar dos cambios ajenos a la función que viajan en la rama: la constitución v1.1.0 y `tests/integration/business-projections/global-setup.ts`. El segundo quita una línea que impedía arrancar todas las pruebas de persistencia; la protección contra usar la base real sigue en `setup-env.ts`.

## Riesgos

- El principio II no se cumple del todo mientras no haya pruebas de navegador automáticas.
- En teléfono, la aplicación no tiene botón de menú: la función solo se abre por su dirección. Ya pasaba antes.
- El calendario destaca por total, así que un día que cae cinco veces puede ganar solo por eso.
- Ninguna ruta ni script del repositorio crea `credit_cards.is_active`; el README explica cómo añadirla en una base vacía.

## Archivos compartidos tocados

`components/app-sidebar.tsx`, `components/tabs/tab-aware-sidebar.tsx` y `utils/tab-utils.ts` (menú y título de la pestaña); `package.json`, `scripts/check.mjs` y `jest.integration.config.js` (listas de pruebas); `README.md`; y `global-setup.ts`, ya explicado. No se tocaron `lib/db.ts`, `components/ui/*`, `context/*` ni el layout.

## Duración: 1 h 49 min (22:51 a 00:40)

| Etapa | Inicio–fin | Min |
|---|---|---|
| Constitución y especificación | 22:51–22:53 | 2 |
| Clarify, 3 rondas | 22:53–23:01 | 8 |
| Plan | 23:01–23:08 | 7 |
| Tareas | 23:08–23:11 | 3 |
| Análisis, 2 rondas | 23:12–23:17 | 5 |
| Implementación: base / frentes / integración | 23:17–23:45 | 10 / 7 / 11 |
| Puerta corta 1 | 23:45–23:54 | 9 |
| Verificación en paralelo | 23:54–00:09 | 15 |
| Arreglos 1, puerta corta 2 y revisión | 00:09–00:22 | 4 / 2 / 7 |
| Arreglos 2, puerta corta 3 y revisión | 00:22–00:31 | 4 / 1 / 4 |
| Puerta final | 00:31–00:40 | 9 |

## Evidencia

`~/orca/evidence/006-weekday-expenses/`: `gates/`, `smoke-tests/`, `ui-review/`, `performance/`, `convergence/`, `walkthrough.md`, `timing.md` y `local-db/` (la base quedó apagada, con sus datos).
