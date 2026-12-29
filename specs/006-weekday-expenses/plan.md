# Implementation Plan: Gastos por día de la semana y calendario del mes

**Branch**: `franktique/feature/gastos-x-dia-semana` | **Date**: 2026-12-28 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/006-weekday-expenses/spec.md`

## Summary

Página nueva, `/dashboard/weekday-expenses`, de solo lectura. Muestra el gasto real por día de la semana para uno o muchos periodos, en total o promedio, con desglose por periodo; y un calendario mensual. Tres rutas `GET` agregan en SQL y devuelven centavos enteros. Las reglas de negocio son funciones puras. Sin tablas, migraciones ni dependencias nuevas. Decisiones y motivos: [research.md](./research.md) (D1–D14).

## Technical Context

**Language/Version**: TypeScript 5, React 18, Next.js 15.2 (App Router)

**Primary Dependencies**: Radix UI con `components/ui`, Tailwind, `lucide-react`; todas instaladas en `package.json`

**Storage**: Neon PostgreSQL, solo lectura de `expenses`, `periods` y `categories`. Preferencia temporal en `sessionStorage`

**Testing**: Jest + Testing Library; suite de persistencia con `TEST_DATABASE_URL` (PostgreSQL local, P3); Playwright + axe pendientes de aprobación

**Target Platform**: navegador de escritorio y teléfono desde 360 px; Vercel

**Project Type**: aplicación web Next.js con interfaz y API en el mismo proyecto

**Performance Goals**: SC-004: menos de 2 s en 19 de 20 intentos, con 24 periodos y 10 000 gastos

**Constraints**: montos exactos; fechas de Colombia; sin cambios en pantallas existentes; texto en español e identificadores en inglés

**Scale/Scope**: un usuario, hasta 240 periodos por consulta, una página y tres rutas

## Constitution Check

*Revisado antes de la investigación y de nuevo después del diseño: mismo resultado.*

| Principio | Estado | Cómo |
|---|---|---|
| I. Un comando de puertas | ✅ | `pnpm check` ya existe. Se añaden las carpetas de la función a sus listas, sin scripts nuevos |
| II. Pruebas por capa | ⚠️ Bloqueo parcial | Unidad, rutas con `sql` simulado y persistencia planeadas por historia. El navegador depende de P1; la persistencia usa la base local (P3, resuelto) |
| III. Arranque documentado | ⚠️ Por confirmar | Se corrige el paso roto del README, se documenta la preparación de una base vacía y se añaden datos de ejemplo con `curl` (D13). La secuencia se confirma contra la base local vacía (T003) |
| IV. Evidencia de humo | ✅ después | La escribe el bot de smoke en `~/orca/evidence/006-weekday-expenses/smoke-tests/` |
| V. Pruebas sin aflojar | ✅ | No se borra ni relaja ninguna. Lo que quede en rojo se reporta |
| VI. El encargo manda | ✅ | Se construyen las cuatro historias. Recortes abajo |

Sin violaciones que justificar. P1 (al final) es un permiso que falta, no una decisión de diseño. P3 está resuelto.

### Choques entre la constitución y las reglas del proyecto

| Choque | Salida |
|---|---|
| II exige pruebas de navegador; `CLAUDE.md` y las restricciones de la constitución exigen aprobar dependencias | Tareas condicionadas a P1. Sin aprobación, `test:e2e` queda en rojo como riesgo abierto |
| II pide carpetas por capa; `CLAUDE.md` pone las pruebas en `__tests__/` junto al código | Unidad y rutas en `__tests__/`; persistencia en `tests/integration/`; navegador en `tests/e2e/`. Cada capa queda separada, como en 003–005 |
| III pide datos de ejemplo; `CLAUDE.md` prohíbe sembradores en el commit | Comandos `curl` en el README, sin código nuevo |
| I pide que `check` pase; el repositorio tiene fallos de tipos y lint anteriores | Nada nuevo en los archivos tocados; lo anterior se reporta |

### Recortes (principio VI)

**Ninguna capacidad del encargo se recorta.** Estos límites ya están en la spec o vienen del entorno:

| Límite | Motivo |
|---|---|
| El calendario muestra un mes a la vez y sin promedio | El encargo pide "calendario del mes"; agrupar muchos periodos se pide para la vista de 7 días (FR-026) |
| Sin filtros por categoría, fondo o medio de pago; sin exportar | No se piden |
| No se añade a la lista del panel dividido | Fuera de la spec; el estado ya separa instancias (D7) |
| Máximo de 240 periodos por consulta | Largo de la URL; son 20 años |
| Sin índice en `expenses` | Falta una medición que lo justifique (D11) |

El promedio y los avisos son añadidos de la spec, no del encargo.

## Project Structure

### Documentation (this feature)

```text
specs/006-weekday-expenses/
├── spec.md
├── plan.md
├── research.md
├── data-model.md
├── quickstart.md
├── contracts/{api,ui,modules}.md
├── checklists/requirements.md
└── tasks.md                      # lo crea /speckit-tasks
```

### Source Code (repository root)

```text
types/weekday-expenses.ts                          # base
lib/weekday-expenses/
├── money.ts  dates.ts  highlight.ts  api-client.ts  notices.ts    # base
├── __tests__/                                     # base
├── server/                                        # A: params, queries, build-summary, api-errors
├── week/                                          # B: textos y valores de la vista
├── calendar/                                      # C: cuadrícula, columnas, intensidad
└── selection/                                     # D: reglas de selección, estado y clave de instancia
hooks/
├── use-latest-fetch.ts                            # base
└── use-weekday-expenses-state.ts                  # D
components/weekday-expenses/
├── shared/                                        # base: avisos y estados de carga
├── week/  calendar/  selection/  detail/          # B, C, D, D
└── weekday-expenses-view.tsx                      # integración
app/api/dashboard/weekday-expenses/
├── {summary,calendar,items}/route.ts              # A
└── __tests__/                                     # A
app/dashboard/weekday-expenses/page.tsx            # integración
tests/integration/weekday-expenses/                # base (prueba mínima y ayudantes) e integración (suite de rutas)
tests/e2e/weekday-expenses/                        # integración, solo con P1
docs/feat-weekday-expenses.md                      # integración
```

**Structure Decision**: se sigue la distribución de `columnar-plan` y `business-projections`. Las subcarpetas coinciden con los frentes, para que el reparto se vea en las rutas.

### Archivos compartidos que se tocan

| Archivo | Cambio | Motivo |
|---|---|---|
| `components/app-sidebar.tsx` | Una opción tras "Gastos por Periodo" | FR-001; es el menú que se ve |
| `components/tabs/tab-aware-sidebar.tsx` | Una línea en `menuItems` | Mantener iguales las dos listas; hoy ese componente no se muestra (D10) |
| `utils/tab-utils.ts` | Una entrada en `routeConfig` | **No previsto en el encargo.** Sin ella la pestaña dice "Dashboard / Weekday Expenses" |
| `package.json`, `scripts/check.mjs` | `app/api/dashboard/weekday-expenses` en `test:integration` | Las listas son manuales |
| `jest.integration.config.js` | `tests/integration/weekday-expenses` en `roots` | Igual |
| `README.md` | Corregir el paso de `.env.example`, preparación de una base vacía, ejemplo con `curl`, mención de la página | Principio III |

No se tocan `lib/db.ts`, `components/ui/*`, `context/*`, `components/split-view-panel.tsx`, el layout ni los proveedores.

## Frentes paralelos

**Base → cuatro frentes a la vez → integración.**

### Base compartida (en serie, un solo agente)

1. `pnpm install --frozen-lockfile`, base de datos local fuera del repositorio (P3) y esquema confirmado desde una base vacía.
2. `types/weekday-expenses.ts` y los módulos base de [contracts/modules.md](./contracts/modules.md), con pruebas: `money`, `dates`, `highlight`, `api-client`, `notices`, `use-latest-fetch`, `NoticesBlock`, `LoadState`, más los dobles de prueba.
3. Listas de pruebas: `package.json`, `scripts/check.mjs`, `jest.integration.config.js`.
4. Puntos de registro: `app-sidebar.tsx`, `tab-aware-sidebar.tsx`, `utils/tab-utils.ts`. Hasta la integración, la opción lleva a una página que aún no existe.
5. Prueba real mínima de persistencia y sus ayudantes en `tests/integration/weekday-expenses/`.

La base termina cuando sus pruebas pasan y sus archivos no tienen errores de lint ni de tipos.

### Frentes

| Frente | Historias | Posee en exclusiva |
|---|---|---|
| **A. Servidor** | Datos de US1–US4 | `lib/weekday-expenses/server/**`, `app/api/dashboard/weekday-expenses/**` |
| **B. Vista de 7 días** | US1, medida de US2, US4 | `lib/weekday-expenses/week/**`, `components/weekday-expenses/week/**` |
| **C. Calendario** | US3 | `lib/weekday-expenses/calendar/**`, `components/weekday-expenses/calendar/**` |
| **D. Selección, estado y detalle** | Selector y conservación de US2; detalle de US1 y US3 | `lib/weekday-expenses/selection/**`, `hooks/use-weekday-expenses-state.ts` y su prueba, `components/weekday-expenses/{selection,detail}/**` |

Cada frente depende solo de la base. Las pruebas van en `__tests__/` dentro de sus carpetas; la del hook de D, en `hooks/__tests__/use-weekday-expenses-state.test.ts`.

**Reglas del checkout común**
- Cada agente escribe solo en lo suyo. Si necesita cambiar la base, se detiene y lo pide.
- Sin `git add`, `commit`, `stash` ni `checkout`. Sin `pnpm format`, `lint:fix`, `pnpm install`, `build` ni `pnpm check`.
- Cada uno corre solo sus pruebas y el lint de sus archivos. Los tipos se miran filtrando por sus rutas.
- Un solo `pnpm dev`, y solo en la integración: comparten `.next/`.

### Integración (en serie, un solo agente)

1. `weekday-expenses-view.tsx`: une el estado (D), las vistas (B y C) y el diálogo (D). Guarda el detalle abierto y lo cierra al cambiar periodos, medida, vista o mes.
2. `page.tsx`: conecta `useBudget()` y cubre la carga y el error de periodos según "Estados de carga" de [contracts/ui.md](./contracts/ui.md).
3. Prueba de la vista unida: abrir con el periodo activo, cambiar de vista y volver, cierre del detalle, opciones de menú y título de la pestaña.
4. README, `docs/feat-weekday-expenses.md`, suite de persistencia de las rutas (`routes.int.test.ts`) y recorrido del quickstart.
5. Con P1: `tests/e2e/playwright.config.ts` y `tests/e2e/weekday-expenses/`.
6. `git diff --stat main...` más `git status --short`, para listar lo que queda fuera de la función.

## Verificación acotada

**Reglas que aplican** (`CLAUDE.md` del proyecto y del usuario)
- Cada `route.ts` nuevo y cada módulo con SQL tiene prueba con `sql` simulado; la lógica pura, prueba unitaria.
- Se compara la respuesta completa con `toEqual`, y los errores con estado, `errorCode`, `message` y `errorDetails`.
- Los datos de persistencia se crean por las rutas, nunca con SQL directo. Nada de `test.skip`.
- El menú y `tab-utils` no tienen pruebas propias hoy: la prueba de la vista unida comprueba también las dos opciones de menú y el título de la pestaña.
- `pnpm build` no comprueba tipos ni lint. Sin referencias a historias ni requisitos en el código o los títulos de prueba.

**Comandos**

```bash
# Pruebas de la función
pnpm exec jest weekday-expenses use-latest-fetch

# Persistencia (P3)
pnpm exec jest -c jest.integration.config.js tests/integration/weekday-expenses

# Lint y formato de los archivos tocados, también los nuevos
FILES=$( { git diff --name-only --diff-filter=d main; git ls-files --others --exclude-standard; } | sort -u | grep -v '^specs/')
echo "$FILES" | grep -E '\.(ts|tsx)$' | xargs pnpm exec eslint
echo "$FILES" | xargs pnpm exec prettier --check

# Tipos: ninguna línea en archivos de la función ni en los compartidos que se tocan
pnpm exec tsc --noEmit --incremental false | grep -E 'weekday-expenses|use-latest-fetch|app-sidebar|tab-aware-sidebar|tab-utils'

pnpm build

# Navegador, solo con P1
pnpm exec playwright test -c tests/e2e/playwright.config.ts tests/e2e/weekday-expenses
```

`pnpm check` completo lo corre solo el revisor de puertas, una vez al final.

**Casos que no pueden faltar**

| Capa | Casos |
|---|---|
| Unidad | 100,40 y 100,49 empatan; `<1 %` y `>99 %`; 999 950 → `1 M`; −0,50 → 0; dos periodos del mismo mes; cruce de mes; fecha futura; mes sin ocurrencias; febrero bisiesto; periodo con mes 0 y 11; hoy cerca de medianoche en Colombia |
| Rutas | Cada parámetro inválido; error de base; respuesta completa; parámetros enviados a `sql` |
| Persistencia | SC-003 contra `GET /api/dashboard`; pendientes, transferencias y no verificados; 250 gastos en tres páginas, sin repetidos; el detalle suma lo mismo que el resumen y el calendario |
| Componentes | Respuestas que llegan en desorden; selección vacía; año parcial; estado ilegible; dos instancias con claves distintas; cambio del periodo activo; nombres accesibles |

**Contra algo real**

| Qué | Dónde |
|---|---|
| SQL, `DECIMAL`, `DATE` y zona horaria | PostgreSQL local con puente HTTP (P3) |
| Sesión (401) y las tres rutas | Aplicación arrancada, con `curl` (quickstart §3) |
| Recorrido, teclado, contraste y 360 px | Navegador real, en claro y oscuro (quickstart §4) |
| SC-001 y SC-002 | Navegador: tiempo hasta leer la frase y número de acciones |
| SC-004 | Build de producción y base local de medición (quickstart §5); no mide la red de Neon |

## Riesgos y preguntas abiertas

| # | Tema | Efecto | Propuesta |
|---|---|---|---|
| P1 | ¿Se aprueban `@playwright/test` y `@axe-core/playwright` como dependencias de desarrollo? | Sin ellas no hay prueba de navegador automática y `pnpm check` queda en rojo | Aprobarlas; mientras tanto, tareas condicionadas |
| P2 | En teléfono no hay ningún botón que abra el menú. Ya pasa hoy en toda la aplicación | La función solo se abre por su dirección; SC-005 no se cumple desde el menú | Añadir `SidebarTrigger` en `components/simple-tab-layout.tsx` como cambio aprobado aparte. Toca el layout, por eso no entra sin permiso; **queda fuera y va al reporte** |
| P3 | No hay `.env.local` ni base de pruebas a mano | Sin base no corren persistencia, smoke ni medición | **Resuelto**: PostgreSQL local en un contenedor propio y desechable, con un puente que habla el protocolo HTTP de Neon. Todo vive fuera del repositorio, en `~/orca/evidence/006-weekday-expenses/local-db/`; el redireccionamiento se hace al arrancar Node, sin tocar `lib/db.ts` ni otro código. Una base para pruebas y smoke, y otra para la medición. Límite: no mide la red ni el arranque de Neon |
| R1 | SC-004 está sin medir | Podría hacer falta un índice | Medir; migrar solo con evidencia (D11) |
| R2 | Una base vacía no se prepara solo con endpoints: falta `category_fund_relationships`, que es un script SQL. La secuencia completa no está probada | Puede retrasar la preparación y el README | Confirmar la secuencia contra la base local vacía (T003) antes de escribirla en el README |
| R3 | "Solo el periodo activo" vuelve a seguir al activo (D8) | La spec no lo precisa | Se aplica salvo que se diga lo contrario |

## Complexity Tracking

Sin violaciones que justificar.
