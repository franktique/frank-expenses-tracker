# Implementation Plan: Columnar plan with Debit/Credit, actuals preload and fill handle

**Branch**: `franktique/feat/cargar-columna-duplicar` | **Date**: 2026-12-17 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/005-columnar-debit-credit-fill/spec.md`

## Summary

Extend the columnar plan (`/simular-columnar`, feature 001) with three
capabilities:

1. **Débito / Crédito per month.** `columnar_plan_cells` gets a
   `payment_type` (`'debit' | 'credit'`) in its primary key; existing cells
   migrate to `debit` through an idempotent `POST
   /api/migrate-columnar-payment-split`. Only expense rows split; Income and
   Saving keep one value (stored as debit). Net and Saldo acumulado subtract
   only Debit. A toolbar toggle "Débito/Crédito" / "Solo total", stored in
   `view_state.paymentView`, switches the grid between two positions per month
   and one read-only total per month for expense rows. Grid, totals, annual
   totals, paste, keyboard, undo/redo, autosave, "Comparar con real", Excel
   export and every existing action work per subcolumn.
2. **Preload from real spending.** New source `type: 'period_actuals'`
   ("Gastos reales de un periodo") that returns Debit and Credit separately
   using the same real-spending rule as "Comparar con real"; that SQL is
   extracted to one helper (`lib/columnar-plan/actual-amounts.ts`) used by
   both routes. The current period source is renamed "Presupuesto de un
   periodo" and also splits by payment type.
3. **Fill handle.** An Excel-like handle on the focused cell / selection /
   selected month; dragging right copies values up to the month under the
   pointer, with preview, "Hasta: <mes>" tooltip, Escape to cancel, one undo
   step, existing autosave, and Ctrl/⌘+Shift+→ as the keyboard alternative.
   Native Pointer Events only; pure range/change logic in
   `lib/columnar-plan/fill-actions.ts`.

Design decisions with rationale: [research.md](./research.md) (D1–D18).

## Technical Context

**Language/Version**: TypeScript 5 (strict), Node 20, `TZ=America/Bogota`

**Primary Dependencies**: Next.js 15 App Router, React 18, Radix via
`components/ui/` (`toggle-group`, `popover`, `tooltip`, `select`,
`dropdown-menu`, `alert-dialog` — all present), Tailwind, Zod, lucide-react,
`xlsx` (already used by `lib/excel-export-utils.ts`), `sql` from `lib/db.ts`.
**No new runtime dependency.** Drag uses native Pointer Events.

**Storage**: Neon PostgreSQL. `columnar_plan_cells.payment_type` + 3-column PK
(migration endpoint + SQL + rollback + README). `columnar_plans.view_state`
JSONB gains `paymentView` (no DDL). Read-only: `budgets`, `expenses`,
`incomes`, `periods`, `simulation_budgets`, `simulation_incomes`. See
[data-model.md](./data-model.md).

**Testing**: Jest + RTL (pure logic, components, routes with `sql` mocked);
Jest persistence suite on `TEST_DATABASE_URL`
(`tests/integration/columnar-payment-split/`); Playwright + axe at desktop and
phone — **not installed, dev dependencies pending user approval** (open item
O1, same as 003/004).

**Target Platform**: Web, desktop browsers for drag/keyboard/paste (≥ 768 px);
phone keeps per-cell editing and row menus. Vercel serverless.

**Project Type**: Monolithic Next.js web app (UI + API routes).

**Performance Goals**: SC-006 — edit in a 60-month × 80-row plan (now up to
9 600 editable cells) re-renders in < 200 ms, measured by the existing
`columnar-grid-perf.test.tsx` in split mode. SC-002 — total of the month
updated < 1 s after commit (synchronous recompute). Fill drag preview updates
once per animation frame.

**Constraints**: integer cents client-side, exact to the peso; one SQL
statement per write batch (no transactions, R2 of 001); sentinel pattern for
any optional WHERE; UI copy Spanish, identifiers English; no edits to shared
files unless required (listed below); no commits by the implementer without
the user's request.

**Scale/Scope**: single user; plans ≤ 120 months, ≤ ~100 rows; batches ≤
24 000 changes (a full fill of 120 months × 100 rows × 2 = 24 000 fits).

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | How |
|---|---|---|
| I. One gate command | ✅ | `pnpm check` (`scripts/check.mjs`) exists. This feature adds `app/api/columnar-plans` and `app/api/migrate-columnar-payment-split` to the first command of `test:integration` in **both** `package.json` and `scripts/check.mjs` (argument change, no new script), and `tests/integration/columnar-payment-split` to `jest.integration.config.js` roots. The implementer runs only the scoped tests, lint and `tsc` of the touched files; the full `pnpm check` is run by the gate reviewer. |
| II. Tests per layer, deterministic | ⚠️ Partial (blocked, not waived) | Per story: unit tests for every pure module (`cell-key`, `grid-positions`, `calculations`, `fill-actions`, `paste-parse`, `preload-mapping`, `compare`, `export-model`, `view-state`, `undo-stack`); route tests with `sql` mocked for every new/changed route and for `actual-amounts.ts`; persistence tests for the migration and per-type upsert; RTL for every changed component (grid, row, cell, toolbar, preload dialog, fill handle, shortcuts help). Browser tests per story (desktop + phone + axe) are planned in `tests/e2e/columnar-debit-credit-fill/` but cannot run until O1 is approved. Drag tests inject the column resolver and use `requestAnimationFrame` fakes — no real clock, no fixed waits. |
| III. Documented start | ✅ | README's migration list gains `curl -b /tmp/sesion -X POST http://localhost:3000/api/migrate-columnar-payment-split`; `docs/feat-columnar-debit-credit-fill.md` documents design, shortcuts and the rollback consequence. |
| IV. Smoke evidence | ✅ (later) | Written by the smoke bot after implementation; quickstart §1–§4 lists the scenarios. |
| V. Tests never loosened | ✅ | Existing columnar tests are **updated** to the new key/shape (the behaviour they pin is kept: same totals, same messages); none is deleted, skipped or relaxed. Net-calculation tests gain the debit-only rule as new cases; old cases without credit keep their expected values. |
| VI. Brief over ease | ✅ | Every requested capability is built with the named technology: `payment_type` in the PK with the exact file names, shared actual-spending helper, `period_actuals` source, native pointer-event drag, Ctrl+Shift+→, `docs/feat-columnar-debit-credit-fill.md`. No AI requested. Quality attributes named by the brief: none (no "robust/scalable/secure"); SC-006 performance is measured by the perf test. Cuts below. |
| Additional constraints | ✅ | English identifiers; no new dependencies (Playwright/axe only if the user approves, asked not added); nothing dev-only ships (no seeders, no captured logs). |

**Gate result**: PASS with one open item (O1) that is a user approval, not a
design violation. **Re-checked after Phase 1**: unchanged — the design adds no
dependency, keeps SQL in `sql` tagged templates, and the only shared files
touched are listed with their reason below.

### Cuts (Principle VI)

| Cut | Reason |
|---|---|
| Drag handle on touch / < 768 px | Spec edge case and assumption: mobile has no range selection or block paste; row menu actions remain. |
| Repeating a multi-month pattern when filling (Excel series) | Clarified out: the rightmost selected cell per row/slot is the source. |
| Undo removing rows created by a preload | Existing 001 limitation (deshacer restaura solo montos); unchanged. |
| Browser tests running in this phase | Not a design cut: blocked by O1 (dependencies not approved). Specs are written when approved; until then the gate's `test:e2e` part stays red and is reported. |

### Open items

- **O1** — Approve dev dependencies `@playwright/test` and
  `@axe-core/playwright` (shared with 003/004) and provide
  `TEST_DATABASE_URL` for the persistence suite. Without them those tasks stay
  red and are reported as open risk; they are not replaced.

## Project Structure

### Documentation (this feature)

```text
specs/005-columnar-debit-credit-fill/
├── spec.md
├── plan.md              # This file
├── research.md          # Phase 0 (D1–D18)
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   ├── api.md           # Phase 1
│   └── ui.md            # Phase 1
├── checklists/requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks — not created here)
```

### Source Code (repository root)

```text
scripts/
├── create-columnar-payment-split-migration.sql      # NEW
├── rollback-columnar-payment-split.sql              # NEW
└── columnar-payment-split-migration-README.md       # NEW

app/api/
├── migrate-columnar-payment-split/
│   ├── route.ts                                     # NEW  POST (idempotent), GET 405
│   └── __tests__/route.test.ts                      # NEW
└── columnar-plans/
    ├── [id]/cells/route.ts                          # payment_type in dedup, upsert, delete; credit only on expense rows
    ├── [id]/months/route.ts                         # duplicateToNext copies payment_type
    ├── [id]/duplicate/route.ts                      # copies payment_type
    ├── [id]/actuals/route.ts                        # uses actual-amounts helper; split response
    ├── [id]/preload-source/route.ts                 # period_actuals; split debit/credit for all sources
    └── __tests__/{cells,months,duplicate,actuals,preload-source,plans}.test.ts   # updated

types/columnar-plan.ts                               # PaymentType, PaymentView, ColumnarCell.paymentType, Zod

lib/columnar-plan/
├── cell-key.ts                                      # NEW  cellKey/parseCellKey/isSplitRow (re-exports PaymentType from types/)
├── grid-positions.ts                                # NEW  positions, resolveCell, stepHorizontal
├── actual-amounts.ts                                # NEW  shared SQL: budgets & real spending by payment type
├── db.ts                                            # loadPlanDetail selects payment_type
├── calculations.ts                                  # per-payment series; net subtracts debit only
├── fill-actions.ts                                  # slots on row/month actions; planFill, resolveDropMonth, fillSourcesFromSelection
├── paste-parse.ts                                   # planPaste over positions
├── preload-mapping.ts                               # SlotAmounts, per-slot replace/fillEmpty, countCellsToZero
├── compare.ts                                       # per-slot comparison
├── export-model.ts                                  # D/C/T leaf columns
├── view-state.ts                                    # paymentView in sanitizeViewState
├── undo-stack.ts                                    # CellChangeRecord.paymentType
├── api-client.ts                                    # types for new shapes, 'period_actuals'
└── __tests__/                                       # cell-key, grid-positions, actual-amounts (NEW) + updated suites

hooks/
├── use-columnar-plan.ts                             # keys via cell-key; reducer month/row removal via parseCellKey; fill actions; paymentView
├── use-columnar-autosave.ts                         # queue key includes paymentType; re-exports cellKey
├── use-columnar-grid-navigation.ts                  # positions, focusable vs editable, month selection, Ctrl/⌘+Shift+→
└── use-columnar-fill-drag.ts                        # NEW  pointer-events drag state machine

components/columnar-plan/
├── columnar-grid.tsx                                # editableRowIds → focusableRowIds, 3-level header, subcolumns, month select, fill preview, action result
├── columnar-row.tsx                                 # split / spanning cells, memo keys per slot
├── columnar-cell.tsx                                # slot, read-only total, tooltip D·C·T
├── columnar-total-cells.tsx                         # D/C/T subcolumns for year/Total/Promedio
├── columnar-totals-footer.tsx                       # spanning cells in split view
├── columnar-toolbar.tsx                             # payment-view toggle, shortcuts button
├── preload-dialog.tsx                               # renamed option, period_actuals, D/C preview, cells-to-zero count
├── row-actions-menu.tsx / copy-to-months-dialog.tsx / increase-dialog.tsx   # show affected subcolumn
├── fill-handle.tsx                                  # NEW
├── keyboard-shortcuts-help.tsx                      # NEW
└── __tests__/                                       # updated + fill-handle, payment-view, shortcuts-help (NEW)

app/simular-columnar/[id]/page.tsx                   # wires toggle, fill, export split

tests/integration/columnar-payment-split/            # NEW persistence suite: setup-db.ts (runs both columnar migrations), helpers.ts, *.int.test.ts
tests/e2e/columnar-debit-credit-fill/                # planned, blocked by O1

docs/feat-columnar-debit-credit-fill.md              # NEW design doc
```

**Structure Decision**: same layout as 001 — pure logic in
`lib/columnar-plan/`, state in `hooks/`, UI in `components/columnar-plan/`,
routes under `app/api/columnar-plans/`. Three new pure modules keep the new
concepts isolated (`cell-key`, `grid-positions`, `actual-amounts`); the fill
drag gets its own hook so `use-columnar-grid-navigation.ts` keeps only
selection/keyboard concerns.

### Files outside the feature (to be listed in the final summary)

| File | Why it must change |
|---|---|
| `lib/excel-export-utils.ts` (`generateColumnarPlanExcel` only) | Export rows now carry all leaf values (D/C/T per group); the generator lives in this shared file since 001. |
| `package.json` (`test:integration` args) and `scripts/check.mjs` | Principle I: route-test folders of the feature run in the integration part; no new script. |
| `jest.integration.config.js` | Add the persistence suite root. |
| `README.md` | Principle III: the new migration call. |
| `docs/feat-simulacion-columnar.md` | One line linking to the new design doc (cells are no longer one value per month). |

Not touched: `context/budget-context.tsx`, `components/ui/*`, `lib/db.ts`,
layout/providers, `migrate-columnar-plans` (the base migration).
`components/ui/toggle-group`, `popover` and `tooltip` are imported as they are,
and `lib/db.ts` is only imported for `sql`; the persistence suite calls
`migrate-columnar-plans` without changing it.

## Implementation order (for /speckit-tasks)

1. **Foundation (blocks everything)**: migration SQL/rollback/README/endpoint
   + test; types; `cell-key.ts`; `CellChangeRecord.paymentType`; `db.ts`;
   `cells`/`months`/`duplicate` routes; reducer/autosave keys; persistence
   suite. After this the app works with everything in Débito.
2. **US1**: calculations (debit-only net), `grid-positions`, navigation
   (focusable vs editable), cell/row/grid/totals rendering (perf test in
   split mode), toggle + `view_state`, shortcuts help, paste, row/month actions with slots, `actual-amounts` +
   actuals + comparison, export.
3. **US2**: preload-source (`period_actuals`, split for all), preload mapping
   per slot, dialog rename/options/preview/count.
4. **US3**: `planFill` & co. (pure + tests), month selection, fill handle +
   drag hook, Ctrl/⌘+Shift+→ (added to the shortcuts help), action result.
5. **Polish**: docs, README, grep audit for
   `` `${rowId}:${monthKey}` `` literals, scoped tests/lint/tsc on touched
   files, quickstart in the browser, `git diff --stat main...`. The full gate
   (`pnpm check`) belongs to the gate reviewer, not to implementation.

## Risks

| Risk | Mitigation |
|---|---|
| A missed `rowId:monthKey` literal silently reads 0 | Single helper + grep audit task + unit test pinning the key format. |
| Reducer month removal uses `endsWith(':<mk>')` | Rewritten with `parseCellKey` (D3) and covered by a reducer test. |
| Perf regression with 2× cells | Perf test must stay < 200 ms; no virtualization dep without approval (D16). |
| Old tab saving during deploy | `paymentType` defaults to `debit`; conflict banner asks to reload. |
| Rollback changes Net | Documented in the rollback script header and design doc. |

## Complexity Tracking

No constitution violation to justify. The new modules (`cell-key`,
`grid-positions`, `actual-amounts`, `use-columnar-fill-drag`) each remove
duplication or isolate a concept that would otherwise spread across the grid
and two routes.
