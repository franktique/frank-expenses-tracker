# Implementation Plan: Simulación de Presupuesto Columnar (Plan columnar)

**Branch**: `feat/simulacion-columnar` (feature dir `001-simulacion-columnar`) | **Date**: 2026-12-08 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/001-simulacion-columnar/spec.md` (con Clarifications de la sesión 2026-12-08)

## Summary

Nueva vista **"Plan columnar"** (`/simular-columnar`), independiente de `/simular`: una grilla tipo hoja de cálculo con filas de Ingresos, Gastos (por categoría, con subgrupos) y Ahorros, y columnas de meses consecutivos (1–120). Calcula en vivo los subtotales, el Neto (Ingresos − Gastos − Ahorros), el Saldo acumulado, el Ahorro acumulado, Total disponible + ahorrado, los totales anuales y el total y promedio de cada fila.

Enfoque técnico:

- **Persistencia**: 4 tablas nuevas `columnar_plan*`. Los meses se representan como `monthKey = year*12 + month0`, la misma base 0–11 que `periods`. Las celdas se guardan dispersas.
- **Escritura**: endpoint batch `PUT /cells` atómico (una sola sentencia con CTEs, porque `lib/db.ts` no tiene transacciones). Autoguardado con cola y reintentos, y `revision` + `BroadcastChannel` para aplicar "gana la última escritura con aviso".
- **Cliente**: estado local con `useReducer` (fuera de `BudgetProvider`), cálculos puros en `lib/columnar-plan/` con centavos enteros y agregados `bigint`, y `<table>` con sticky en 3 ejes.
- **Exportación**: se extiende `lib/excel-export-utils.ts` y se genera en el cliente.
- **Precarga y comparación**: dos endpoints de solo lectura; el mapeo es puro en el cliente.

## Technical Context

**Language/Version**: TypeScript 5 (strict per `tsconfig.json`), Node runtime de Next.js 15.2

**Primary Dependencies**: Next.js 15 App Router, React 18, Radix UI + Tailwind (shadcn `components/ui/`), Zod 3, `xlsx@0.18.5` (ya instalado), `lucide-react`. **Sin dependencias nuevas**; `@tanstack/react-virtual` queda solo como contingencia (research R9).

**Storage**: Neon PostgreSQL serverless vía `sql` de `lib/db.ts` (HTTP, sin transacciones). Tablas nuevas: `columnar_plans`, `columnar_plan_subgroups`, `columnar_plan_rows`, `columnar_plan_cells`. Solo se leen las tablas existentes. El estado de colapso va en `columnar_plans.view_state` (JSONB).

**Testing**: Jest 30 + React Testing Library (jsdom). Tests en `__tests__/` junto al código: `lib/columnar-plan/__tests__/`, `components/columnar-plan/__tests__/`, `app/api/columnar-plans/__tests__/`, `hooks/__tests__/use-columnar-autosave.test.ts` y `lib/__tests__/excel-export-columnar.test.ts`. Además `pnpm lint` + `npx tsc --noEmit` (obligatorios: el build ignora los errores de tipos y lint).

**Target Platform**: Navegadores modernos de escritorio y móvil (≥ 360 px; sin acciones de escritorio por debajo de 768 px). Servidor: Vercel/Next serverless. `TZ=America/Bogota`.

**Project Type**: Aplicación web monolítica Next.js (UI + API routes en el mismo repo).

**Performance Goals**: edición → totales actualizados en < 200 ms en un plan de 60 meses × 80 filas (SC-002); desplazamiento fluido con sticky en 3 ejes (SC-003); un pegado o precarga máxima (24 000 celdas) se guarda en una sola petición.

**Constraints**: montos hasta 999 999 999 999 con 2 decimales y sin pérdida de precisión en los acumulados; ≤ 120 meses; pegado ≤ 200 × 120; deshacer ≤ 20 pasos en sesión; UI en español con formato es-CO; WHERE condicionales con el patrón sentinel; migración como `app/api/migrate-*` + `scripts/*.sql` + rollback.

**Scale/Scope**: un solo usuario; decenas de planes; hasta 120 × ~200 celdas por plan (~24 000). Dos páginas nuevas, ~12 archivos de ruta API, ~14 módulos en `lib/columnar-plan/` (10 puros + 4 de API), ~16 componentes.

No quedan puntos **NEEDS CLARIFICATION**: los 7 temas diferidos por la spec y los desconocidos técnicos se resolvieron en [research.md](./research.md) (R1–R18).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

`.specify/memory/constitution.md` todavía es la **plantilla sin ratificar** (solo placeholders), así que no hay principios formales que evaluar. Como gates efectivos se usan las reglas obligatorias del repo (`CLAUDE.md`):

| Gate (CLAUDE.md) | Pre-diseño | Post-diseño | Cómo se cumple |
|---|---|---|---|
| Acceso a BD solo vía `sql` de `@/lib/db` | ✅ | ✅ | Todas las rutas usan `sql`; la atomicidad se logra con sentencias únicas con CTEs, sin cliente nuevo (R2) |
| WHERE condicionales con el patrón sentinel | ✅ | ✅ | Filtros opcionales (`type`, `subgroupId`) con `${x}::text IS NULL OR …`; sin composición de fragmentos `sql` vacíos |
| Migración = `app/api/migrate-*/route.ts` + `scripts/create-*-migration.sql` + `scripts/rollback-*.sql` + tipos en `types/` | ✅ | ✅ | `migrate-columnar-plans`, `create-columnar-plans-migration.sql`, `rollback-columnar-plans.sql`, `types/columnar-plan.ts` (R18) |
| No romper saldos de fondos (`funds.current_balance`) | ✅ | ✅ | El plan no escribe en `expenses`, `incomes`, `budgets` ni `funds` (Assumptions) |
| `/simular` sin cambios de comportamiento (FR-003) | ✅ | ✅ | Solo se agrega un enlace; las tablas `simulation_*` solo se leen |
| `pnpm lint` y `npx tsc --noEmit` en verde | ✅ | ✅ | Paso final de cada tarea; incluido en quickstart |
| Tests en `__tests__/` junto al código; cobertura de `lib/` y `components/` | ✅ | ✅ | La lógica de negocio queda en módulos puros testeables (R6–R8, R11, R12) |
| UI en español, identificadores en inglés | ✅ | ✅ | `contracts/ui.md` |
| `AssistantProvider` / `ConditionalLayout` (latch `hasLoadedOnce`) intactos | ✅ | ✅ | La página no usa `refreshData()` de `BudgetProvider` al montar. Usa su propio hook de fetch |

**Resultado**: PASS (pre y post diseño). No hay violaciones, así que Complexity Tracking queda vacío.

## Project Structure

### Documentation (this feature)

```text
specs/001-simulacion-columnar/
├── spec.md
├── plan.md              # este archivo
├── research.md          # Phase 0 (R1–R18)
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   ├── api.md           # endpoints /api/columnar-plans
│   └── ui.md            # rutas, selectores data-*, teclado, mensajes
├── checklists/
└── tasks.md             # Phase 2 (/speckit-tasks, no lo crea este comando)
```

### Source Code (repository root)

```text
types/
└── columnar-plan.ts                       # tipos + Zod + COLUMNAR_LIMITS

scripts/
├── create-columnar-plans-migration.sql
├── rollback-columnar-plans.sql
└── columnar-plans-migration-README.md

app/
├── api/
│   ├── migrate-columnar-plans/route.ts
│   └── columnar-plans/                    # ver contracts/api.md (12 route.ts)
│       └── __tests__/
├── simular-columnar/
│   ├── page.tsx                           # lista / estado vacío
│   └── [id]/page.tsx                      # grilla / "Plan no encontrado"
└── simular/page.tsx                       # + enlace "Plan columnar (multi-mes)"

lib/
├── columnar-plan/                         # lógica pura sin React ni BD, más helpers de API (db.ts y api-errors.ts en servidor, api-client.ts en cliente)
│   ├── months.ts                          # monthKey ↔ year/month0 ↔ periods ↔ "2027-01" (R1)
│   ├── money.ts                           # string decimal ↔ centavos, formato es-CO con bigint (R8)
│   ├── calculations.ts                    # computePlanTotals, firstNegativeMonthKey (R7, R8)
│   ├── fill-actions.ts                    # rellenar, copiar a meses, incremento %, duplicar/vaciar mes (R8)
│   ├── paste-parse.ts                     # parsePastedAmount (parser único: celda y pegado), parseClipboardBlock, planPaste (R6)
│   ├── undo-stack.ts                      # push/undo/redo/prune (R11)
│   ├── names.ts                           # normalizeName, validateName, proposeCopyName (FR-002a)
│   ├── preload-mapping.ts                 # vista previa y cambios de precarga (R12)
│   ├── export-model.ts                    # modelo de filas/columnas para Excel (R3)
│   ├── db.ts                              # helpers SQL de servidor (sentencias CTE de batch, carga de plan)
│   ├── api-errors.ts                      # apiError, parsePlanId (servidor)
│   ├── api-client.ts                      # fetch tipado de /api/columnar-plans (cliente)
│   ├── view-state.ts                      # sanitizeViewState, toggles de colapso (R4)
│   ├── compare.ts                         # buildComparison (R13)
│   └── __tests__/
└── excel-export-utils.ts                  # + generateColumnarPlanExcel, generateColumnarPlanFilename; exportar applyCurrencyFormat

hooks/
├── use-columnar-plan.ts                   # carga, reducer, acciones estructurales
├── use-columnar-autosave.ts               # cola, debounce, reintentos, revision/conflict, BroadcastChannel (R5, R10)
└── use-columnar-grid-navigation.ts        # selección/edición por teclado (contracts/ui.md)

components/
├── columnar-plan/
│   ├── columnar-plan-list.tsx             # lista + estado vacío + crear/renombrar/duplicar/eliminar
│   ├── create-plan-dialog.tsx             # incl. "Copiar estructura desde simulación" (lee localStorage, R16)
│   ├── columnar-grid.tsx                  # tabla sticky, encabezados de años colapsables
│   ├── columnar-row.tsx                   # React.memo por fila
│   ├── columnar-cell.tsx                  # celda editable + errores en línea + data-*
│   ├── columnar-totals-footer.tsx         # Neto, Saldo acumulado, Ahorro acumulado, Total disponible + ahorrado
│   ├── columnar-toolbar.tsx               # meses, deshacer/rehacer, comparar, exportar, estado de guardado, chip de primer negativo
│   ├── row-actions-menu.tsx               # "⋯": rellenar, copiar a meses, incremento %, duplicar mes, ocultar, quitar
│   ├── increase-dialog.tsx                # incremento % con vista previa de factores
│   ├── copy-to-months-dialog.tsx
│   ├── duplicate-month-dialog.tsx         # "Duplicar mes…": origen → mes existente o nuevo mes al final
│   ├── preload-dialog.tsx                 # fuente → meses → vista previa → aplicar
│   ├── manage-rows-dialog.tsx             # agregar categoría/ingreso/ahorro, subgrupos, reordenar
│   ├── conflict-banner.tsx
│   └── __tests__/
├── app-sidebar.tsx                        # + <SidebarMenuItem> "Plan columnar" bajo "Simular"
└── tabs/tab-aware-sidebar.tsx             # + ítem "Plan columnar" bajo "Simular"

docs/
└── feat-simulacion-columnar.md            # design doc según la convención del repo
```

**Structure Decision**: monolito Next.js existente. La feature sigue el patrón de las demás áreas (CLAUDE.md, "Feature areas"): una página bajo `app/`, un grupo de API bajo `app/api/`, un archivo de tipos y la lógica en `lib/`. La lógica de cálculo y edición se aísla en `lib/columnar-plan/` como funciones puras para cumplir SC-004 (una sola fuente de totales para la grilla y el Excel) y para que sea testeable sin React ni BD.

## Decisiones sobre los temas diferidos por la spec

| # | Tema | Decisión (detalle en research.md) |
|---|---|---|
| 1 | periods 0–11 vs. funds.ts 1–12 | `monthKey = year*12 + month0` en todo el plan; un único módulo `months.ts`; prohibido usar los esquemas 1–12 de `types/funds.ts`; tests de borde (R1) |
| 2 | Endpoint batch | `PUT /api/columnar-plans/[id]/cells` con una sola sentencia CTE atómica, celdas dispersas, ≤ 24 000 cambios, `createRows` opcional para la precarga (R2) |
| 3 | Export a Excel | Extender `lib/excel-export-utils.ts` (`generateColumnarPlanExcel`, filename, exportar `applyCurrencyFormat`), con el modelo desde el mismo motor de cálculo (R3) |
| 4 | Estado de colapso | `columnar_plans.view_state` JSONB en servidor, PATCH con debounce, sin incrementar `revision` (R4) |
| 5 | Concurrencia | Last-write-wins por celda + `revision`/`baseRevision` → `conflict` + banner "Recargar"; `BroadcastChannel` entre pestañas y paneles; recargar vacía la pila de deshacer (R5) |
| 6 | Parseo de pegado | Algoritmo y tabla de 18 casos; `"1,500"` = 1,5 y `"1.500"` = 1500. FR-020 ya alineado. `parsePastedAmount` es el parser único de montos (celda y pegado) (R6) |
| 7 | SC-007 verificable | `firstNegativeMonthKey` en el motor, `data-negative` / `data-first-negative`, chip `first-negative-indicator` con scroll; tests unit + RTL (R7) |

## Riesgos y notas para tasks/analyze

Los cuatro puntos siguientes quedaron **resueltos en /speckit-analyze (2026-12-08)** y ya están reflejados en spec.md:

- **FR-020 vs. regla de la coma**: FR-020, Clarifications y Edge Cases ya dicen que la regla de los 3 dígitos aplica solo al punto; una sola coma es decimal (`"1,500"` = 1,5) (R6).
- **Gasto real vs. dashboard**: la spec ya no dice "misma definición que el dashboard". FR-027 define el gasto real como todos los métodos de pago, sin pendientes y sin transferencias (`destination_fund_id IS NULL`), y aclara que puede diferir del dashboard en las transferencias (R13).
- **"Categoría activa/inactiva"**: `categories` no tiene ese flag; FR-009 y Edge Cases ya dicen que toda categoría existente cuenta como activa (R14).
- **Deshacer una precarga que creó filas**: restaura los montos, pero las filas nuevas quedan en el plan con montos en 0 (R11; FR-021 y US5-AS8). Se avisa en la vista previa.
- **Agregados de filas de saldo** (nuevo, FR-015a): Total anual y Total = valor al cierre; Promedio vacío; el Promedio se redondea alejándose de cero solo para mostrar y exportar.
- **Rendimiento**: sin virtualización en v1. Si la medición del quickstart §4 falla, se usa `@tanstack/react-virtual` (R9).
- **Orden de implementación sugerido**: migración + tipos → `lib/columnar-plan` puro con tests → API de planes, meses, filas y celdas → grilla y autoguardado (US1) → edición masiva y deshacer (US2) → colapso y totales anuales (US3) → gestión de filas (US4) → precarga (US5) → comparar (US6) → lista, duplicar y exportar (US7) → sidebar y enlace.

## Complexity Tracking

> No hay violaciones de los gates; no aplica.
