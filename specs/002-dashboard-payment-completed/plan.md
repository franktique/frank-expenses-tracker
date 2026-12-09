# Implementation Plan: Marcar categoría como "pago completado" en el Dashboard

**Branch**: `franktique/feat/dasboard-completed-check` | **Date**: 2026-12-09 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/002-dashboard-payment-completed/spec.md`

## Summary

Agregar un checkbox "pago completado" por categoría en la tabla de resumen del
Dashboard. La marca se persiste por (categoría, periodo) en una tabla nueva
`category_payment_completions` (existe fila = marcada, cascada con categoría y
periodo) y sólo se puede cambiar en el periodo activo mediante
`PUT /api/dashboard/payment-completions`, que recibe el estado deseado. El
Dashboard recibe `completedCategoryIds` en `GET /api/dashboard`, y un hook
cliente mantiene el estado optimista con "último gana" por categoría. Con ese
set: (1) `calculateCashObligationBalance` usa `cash_amount + debit_amount` en vez
de `cash_debit_budget` para las categorías marcadas; (2) la celda de nombre se
pinta del verde de "pagado" con prioridad sobre los demás colores, más un ícono
si hay pendientes; (3) el filtro "Solo sin pagos" oculta las marcadas. Detalle
de decisiones en [research.md](./research.md).

## Technical Context

**Language/Version**: TypeScript 5 (strict), Node 20

**Primary Dependencies**: Next.js 15 App Router, React 18, Radix UI (`components/ui/checkbox.tsx`, `tooltip.tsx`), Zod, lucide-react, `@neondatabase/serverless` vía `lib/db.ts`

**Storage**: Neon PostgreSQL — nueva tabla `category_payment_completions` (ver [data-model.md](./data-model.md))

**Testing**: Jest + React Testing Library (`pnpm test`), más `pnpm lint` y `npx tsc --noEmit`

**Target Platform**: Web (navegador de escritorio y móvil), serverless Next.js; `TZ=America/Bogota`

**Project Type**: Aplicación web Next.js monolítica (UI + rutas API en el mismo repo)

**Performance Goals**: Cambio visible de checkbox/color/KPI < 1 s percibido (SC-002) — se logra con actualización optimista, sin esperar red

**Constraints**: Sin sincronización en vivo entre pestañas; el Dashboard no debe romperse si la migración no se ha corrido; los demás KPIs, columnas, totales y el export no cambian numéricamente (FR-010)

**Scale/Scope**: Un único usuario; decenas de categorías por periodo; 1 tabla, 1 ruta nueva, 1 migración, ~4 archivos modificados

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

`.specify/memory/constitution.md` es aún la plantilla sin completar (sin
principios ratificados). Como gates se usan las convenciones obligatorias de
`CLAUDE.md`:

| Gate | Pre-diseño | Post-diseño |
|------|-----------|-------------|
| Migraciones como `app/api/migrate-*/route.ts` + `scripts/create-*-migration.sql` + `scripts/rollback-*.sql`, idempotentes | ✅ previsto | ✅ `migrate-payment-completions` (GET/POST crea, DELETE revierte) |
| Acceso a BD sólo vía `sql` de `lib/db.ts`; WHERE condicional con patrón sentinel | ✅ | ✅ consultas sin WHERE condicional; no se componen fragmentos |
| Tipos actualizados en `types/` tras cambio de esquema; Zod para validación | ✅ | ✅ `types/payment-completions.ts`, `DashboardData.completedCategoryIds` |
| Saldos de fondos (`funds.current_balance`) sin cambios inconsistentes | ✅ no aplica | ✅ la marca no toca gastos ni fondos |
| UI en español, identificadores en inglés | ✅ | ✅ textos y errores definidos en español en contracts |
| Tests Jest en `__tests__/` junto al código | ✅ | ✅ 4 archivos de prueba en research R9; tasks.md suma 3 (ruta `GET /api/dashboard`, hook, componente RTL) |
| `pnpm lint` + `npx tsc --noEmit` antes de dar por hecho (build ignora errores) | ✅ | ✅ incluido en quickstart §1 |
| `ConditionalLayout` `hasLoadedOnce` latch y orden de providers intactos | ✅ | ✅ estado local en el Dashboard; no se toca `BudgetProvider` ni el layout |

Resultado: **PASS** en ambas evaluaciones. Sin violaciones; Complexity Tracking vacío.

## Project Structure

### Documentation (this feature)

```text
specs/002-dashboard-payment-completed/
├── plan.md              # Este archivo
├── research.md          # Fase 0
├── data-model.md        # Fase 1
├── quickstart.md        # Fase 1
├── contracts/
│   └── api.md           # Fase 1: PUT payment-completions, GET dashboard, migración, UI
├── checklists/
└── tasks.md             # Fase 2 (/speckit-tasks — no lo crea este comando)
```

### Source Code (repository root)

```text
scripts/
├── create-payment-completions-migration.sql      # NUEVO
└── rollback-payment-completions.sql              # NUEVO

app/api/
├── migrate-payment-completions/route.ts          # NUEVO: GET/POST crea, DELETE revierte
└── dashboard/
    ├── route.ts                                  # MOD: + completedCategoryIds (tolera 42P01)
    ├── __tests__/completed-category-ids.test.ts  # NUEVO (tasks T010)
    └── payment-completions/
        ├── route.ts                              # NUEVO: PUT estado deseado, sólo periodo activo
        └── __tests__/route.test.ts               # NUEVO

types/
├── dashboard.ts                                  # MOD: DashboardData.completedCategoryIds;
│                                                 #      calculateCashObligationBalance(…, completedIds?)
├── payment-completions.ts                        # NUEVO: Zod request schema + response type
└── __tests__/dashboard-cash-obligation.test.ts   # MOD: casos con marcas

lib/
├── dashboard-row-status.ts                       # NUEVO: color de fila + indicador de pendientes
├── payment-completion-state.ts                   # NUEVO: reductor puro optimista / último gana
└── __tests__/
    ├── dashboard-row-status.test.ts              # NUEVO
    └── payment-completion-state.test.ts          # NUEVO

hooks/
├── use-payment-completions.ts                    # NUEVO: estado + PUT + toast de error
└── __tests__/use-payment-completions.test.ts     # NUEVO (tasks T014)

components/
├── dashboard-view.tsx                            # MOD: checkbox, color, indicador, filtro,
│                                                 #      KPI con marcas, tooltip del KPI
└── __tests__/dashboard-payment-completion.test.tsx  # NUEVO (tasks T021, T029)

docs/
└── feat-dashboard-payment-completed.md           # NUEVO (tasks T039)
```

**Structure Decision**: Monolito Next.js existente. Lógica pura en `lib/` y
`types/` (testeable con Jest), I/O en `app/api/` y en un hook dedicado, y la vista
`components/dashboard-view.tsx` sólo cablea. No se toca `BudgetProvider` porque
la marca sólo la consume el Dashboard.

## Implementation Notes (para /speckit-tasks)

Orden sugerido de dependencias:

1. **Esquema**: SQL de creación/rollback + `migrate-payment-completions` (R2, R3).
2. **Tipos y cálculo**: `types/payment-completions.ts`; extender
   `calculateCashObligationBalance` + tests (R1) — habilita US1 aislada.
3. **API**: `PUT /api/dashboard/payment-completions` + tests (R5);
   `GET /api/dashboard` devuelve `completedCategoryIds` (R4).
4. **Estado cliente**: `lib/payment-completion-state.ts` + tests, luego
   `hooks/use-payment-completions.ts` (R6).
5. **Color**: `lib/dashboard-row-status.ts` + tests extrayendo la cascada actual (R7).
6. **UI**: cablear en `components/dashboard-view.tsx` checkbox, color, indicador,
   filtro, KPI y tooltip (R8).
7. **Validación**: quickstart §1–§4.

Mapeo de historias: US1 → pasos 1–4 y 6 (KPI); US2 → pasos 5–6 (color);
US3 → la PK por periodo + 409 en pasos 1 y 3, y el reset del hook al cambiar
`periodId`.

Riesgos:
- **Migración no corrida en producción**: mitigado devolviendo `[]` ante `42P01`
  en el GET; el PUT devolverá 500 hasta migrar — documentar en el PR.
- **Refactor de color**: la cascada extraída debe preservar exactamente las
  condiciones actuales (incluidos umbrales 30 %/10 % sobre `expected_amount`);
  cubrir con tests antes de mover el código.

## Complexity Tracking

Sin violaciones que justificar.
