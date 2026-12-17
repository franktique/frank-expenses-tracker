---

description: "Task list for Columnar plan with Debit/Credit, actuals preload and fill handle"
---

# Tasks: Columnar plan with Débito/Crédito, actuals preload and fill handle

**Input**: Design documents from `specs/005-columnar-debit-credit-fill/`

**Prerequisites**: plan.md, spec.md, research.md (D1–D18), data-model.md, contracts/api.md, contracts/ui.md, quickstart.md

**Tests**: Required by the repo (constitution II, CLAUDE.md "Definition of done"): route tests with `sql` mocked, unit tests for pure `lib/columnar-plan` modules, RTL for every changed component, a persistence suite, and browser specs (blocked by O1). Assertions use `toEqual` on the full payload; error responses assert `status` plus the whole `{ error, code, field? }` body (research D17). No comment or test title may mention tickets or acceptance criteria.

**Organization**: One phase per delivery step, at most 15 tasks per phase because the implementer takes one phase at a time. Stories: US1 Débito/Crédito (P1), US2 precarga desde gastos reales (P2), US3 tirador de relleno (P2). A phase ends green on its own tests before the next starts.

## Format: `[ID] [P?] [Story] Description with file path`

- **[P]**: can run in parallel (different files, no dependency on an incomplete task)
- **[Story]**: US1 / US2 / US3 (only in story phases)
- **[BLOCKED-O1]**: needs `@playwright/test` + `@axe-core/playwright` approved by the user (open item O1). Do NOT add the dependencies; leave the task unchecked and report it.

## Rules that apply to every task

- Identifiers in English, UI copy in Spanish. `sql` always from `@/lib/db`; optional WHERE uses the sentinel pattern.
- Every cell key is built with `cellKey()` from `lib/columnar-plan/cell-key.ts`; never a `${rowId}:${monthKey}` literal.
- Do not touch `context/budget-context.tsx`, `components/ui/*`, `lib/db.ts`, layout or providers. Allowed shared-file edits are only those listed in plan.md "Files outside the feature".
- No new dependencies, no new `package.json` scripts, no commits.

---

## Phase 1: Setup (gate wiring)

**Purpose**: make the feature's test folders part of the single gate command (constitution I). Argument changes only.

- [X] T001 Add both `app/api/columnar-plans` and `app/api/migrate-columnar-payment-split` to the first command of `test:integration` in `package.json` (argument change, no new script; neither folder is listed today)
- [X] T002 Mirror the same two arguments in the first `test:integration` command of `scripts/check.mjs` so `pnpm check` runs both route-test folders
- [X] T003 Add the `tests/integration/columnar-payment-split` root to `jest.integration.config.js`

**Checkpoint**: `package.json`, `scripts/check.mjs` and `jest.integration.config.js` agree on the folders; nothing else changed.

---

## Phase 2: Foundational A — schema, types and routes (blocks all stories)

**Purpose**: after this phase the app works with every value stored as Débito and the API speaks `paymentType`.

- [X] T004 [P] Write `scripts/create-columnar-payment-split-migration.sql`: `ALTER TABLE columnar_plan_cells ADD COLUMN IF NOT EXISTS payment_type VARCHAR(6) NOT NULL DEFAULT 'debit'` (keep the DEFAULT after migrating); `DO $$` block adding `columnar_plan_cells_payment_type_check CHECK (payment_type IN ('debit','credit'))` only if missing; `DO $$` block that reads `pg_index`/`pg_attribute` and, only when the current PK is not `{row_id, month_key, payment_type}`, drops it and adds `columnar_plan_cells_pkey PRIMARY KEY (row_id, month_key, payment_type)`; final `SELECT payment_type, COUNT(*) … GROUP BY payment_type`. `amount NUMERIC(15,2) NOT NULL CHECK (amount > 0 AND amount <= 999999999999)` stays unchanged.
- [X] T005 [P] Write `scripts/rollback-columnar-payment-split.sql`: fold credit into debit with `amount = LEAST(amount + credit.amount, 999999999999)` where a credit cell exists for the same `(row_id, month_key)`; `UPDATE` credit-only cells to `'debit'`; `DELETE` remaining credit cells; drop PK; drop column `payment_type`; `ADD PRIMARY KEY (row_id, month_key)`. Header comment states that Net and Saldo acumulado change after a rollback because credit becomes debit.
- [X] T006 [P] Write `scripts/columnar-payment-split-migration-README.md` (what it does, order after `migrate-columnar-plans`, idempotency, rollback consequence, `curl -b /tmp/sesion -X POST http://localhost:3000/api/migrate-columnar-payment-split`)
- [X] T007 Create `app/api/migrate-columnar-payment-split/route.ts`: `POST` runs the migration with `sql` and returns `200 { success: true, message: "Migración Débito/Crédito del plan columnar aplicada", cells: { debit, credit } }`; failure returns `500 { success: false, error: <postgres message> }`; `GET` returns `405 { success: false, error: "Este endpoint solo acepta POST. Usa POST /api/migrate-columnar-payment-split." }` (pattern of `app/api/migrate-columnar-plans/route.ts`)
- [X] T008 [P] Create `app/api/migrate-columnar-payment-split/__tests__/route.test.ts` with `sql` mocked: 200 body (`toEqual` full body, counts), second call identical, 500 body, GET 405 body, and an assertion that the executed SQL text contains `payment_type`, the CHECK name and the PK columns
- [X] T009 Update `types/columnar-plan.ts`: `PAYMENT_TYPES = ['debit','credit'] as const`, `PaymentType`, `PaymentView = 'split' | 'total'`, `ColumnarCell.paymentType`, `ColumnarViewState.paymentView?`, Zod `paymentTypeSchema = z.enum(PAYMENT_TYPES)`, `cellChangeSchema.paymentType = paymentTypeSchema.default('debit')`, `viewStateSchema.paymentView = z.enum(['split','total']).optional()`, `preloadSourceQuerySchema.type = z.enum(['simulation','period','period_actuals'])`; create `types/__tests__/columnar-plan.test.ts` covering `paymentTypeSchema`, the `debit` default of `cellChangeSchema`, `viewStateSchema.paymentView` and the three preload types (valid and rejected values)
- [X] T010 Update `lib/columnar-plan/db.ts` (`loadPlanDetail` selects `payment_type` and returns `paymentType` on every cell) and extend `lib/columnar-plan/__tests__/db-helpers.test.ts` with a `toEqual` on the full cells payload including `paymentType`
- [X] T011 Update `app/api/columnar-plans/[id]/cells/route.ts`: dedup key `(rowId, monthKey, paymentType)` last one wins; upsert `ON CONFLICT (row_id, month_key, payment_type)`; `"0"` deletes only that payment type's cell; a `credit` change on an income/saving row (including a row created in the same batch) is dropped by the `valid` CTE joining `columnar_plan_rows.section` and counted in `skipped`; invalid `paymentType` → `400 VALIDATION` with `field: "changes.<i>.paymentType"`; omitted `paymentType` defaults to `debit`; one SQL statement per batch (no transactions)
- [X] T012 Update `app/api/columnar-plans/__tests__/cells.test.ts` for T011: same row+month with debit and credit are two upserts, dedup per type, `"0"` deletes only one type, credit on income dropped and counted in `skipped`, default `debit`, invalid type error body `toEqual`, full `{ revision, conflict, applied, skipped }` payload
- [X] T013 [P] Update `app/api/columnar-plans/[id]/months/route.ts` (`duplicateToNext` copies every payment type, response `cells[]` include `paymentType`; DELETE removes every payment type of the month) and `app/api/columnar-plans/__tests__/months.test.ts`
- [X] T014 [P] Update `app/api/columnar-plans/[id]/duplicate/route.ts` (copies `payment_type` with each cell) and `app/api/columnar-plans/__tests__/duplicate.test.ts`
- [X] T015 Update `app/api/columnar-plans/[id]/route.ts` (GET returns `paymentType` on cells; PATCH accepts `viewState.paymentView`, anything else → `400 { error: <zod message>, code: "VALIDATION", field: "viewState.paymentView" }`, viewState-only save does not bump `revision`) and `app/api/columnar-plans/__tests__/plans.test.ts` with full-body `toEqual`

**Checkpoint**: `pnpm test app/api/columnar-plans app/api/migrate-columnar-payment-split lib/columnar-plan/__tests__/db-helpers.test.ts` green.

---

## Phase 3: Foundational B — client keys, positions and state (blocks all stories)

**Purpose**: single key helper, rectangular grid model and per-slot undo/autosave, so the UI keeps working with everything in Débito.

- [x] T016 [P] Create `lib/columnar-plan/cell-key.ts` re-exporting `PaymentType` and `PAYMENT_TYPES` from `types/columnar-plan.ts` (defined once, in T009; never redeclared here) and exporting `CellSlot = PaymentType | 'total'`, `cellKey(rowId, monthKey, paymentType)` → `"<rowId>:<monthKey>:<paymentType>"`, `domCellId(rowId, monthKey, slot)`, `parseCellKey(key)` → `{ rowId, monthKey, slot } | null`, `isSplitRow(row)` (`row.section === 'expense'`)
- [x] T017 [P] Create `lib/columnar-plan/__tests__/cell-key.test.ts`: pins the key format, round trip through `parseCellKey`, `null` on malformed keys, `isSplitRow` for each section
- [x] T018 [P] Create `lib/columnar-plan/grid-positions.ts`: `GridPosition`, `buildPositions(visibleMonthKeys, paymentView)` (two positions per month in `split`, one `total` in `total`), `resolveCell(row, position, paymentView)` → `{ rowId, monthKey, slot, storage, editable, domSlot }` and `stepHorizontal(row, posIndex, delta, positions, paymentView)` following the truth table of research D5 (split+expense `[slot]` editable; split+non-split both positions → `['debit']`, editable only via the debit position, credit position is a paste-discard target; total+expense `['debit','credit']` not editable but focusable; total+non-split `['debit']` editable)
- [x] T019 [P] Create `lib/columnar-plan/__tests__/grid-positions.test.ts` covering every row of the truth table, hidden/collapsed years contributing no positions, ←/→ skipping duplicate DOM cells on income rows, and ↑/↓ keeping the position index
- [x] T020 Update `lib/columnar-plan/undo-stack.ts`: `CellChangeRecord` gains `paymentType: PaymentType`, `UndoApply.apply` items gain `paymentType`, `pruneUndoStack` logic unchanged; update `lib/columnar-plan/__tests__/undo-stack.test.ts` (per-slot records, prune by row+month)
- [x] T021 Update `lib/columnar-plan/api-client.ts`: request/response types for `paymentType`, `'period_actuals'`, and the new actuals and preload-source shapes from contracts/api.md; keep behaviour otherwise
- [x] T022 Update `hooks/use-columnar-autosave.ts`: queue key includes `paymentType` via `cellKey`, re-export `cellKey` from `lib/columnar-plan/cell-key.ts` (single definition), payload changes carry `paymentType`; update `hooks/__tests__/use-columnar-autosave.test.ts` (debit and credit of the same row+month are separate queue entries, last write wins per slot)
- [x] T023 Update `hooks/use-columnar-plan.ts` keys: build every cell key with `cellKey`, load `paymentType` from the plan detail, `editCell`/`applyChanges` carry `paymentType`, rewrite reducer `ROW_REMOVED` and `PLAN_UPDATED` month removal with `parseCellKey(key).monthKey === mk` (the old `endsWith(':<mk>')` test breaks with the new format), keep behaviour identical for Débito-only data
- [x] T024 Create `hooks/__tests__/use-columnar-plan-keys.test.ts` with reducer coverage (the existing `use-columnar-plan-reload.test.ts` is only updated if T023 changes what it pins): removing a month removes both slots of that month only, removing a row removes every key of the row, undo/redo restores per `paymentType`
- [x] T025 Update `lib/columnar-plan/view-state.ts` (`sanitizeViewState` keeps `paymentView` only if `'split' | 'total'`, otherwise drops it ⇒ default `'split'`) and `lib/columnar-plan/__tests__/view-state.test.ts`; expose `paymentView` and `setPaymentView` from `hooks/use-columnar-plan.ts` using the existing debounced `PATCH { viewState }` (no revision, no undo) with a test in `hooks/__tests__/use-columnar-plan-viewstate.test.ts`
- [x] T026 Create the persistence suite, following `tests/integration/credit-card-statements/`: (a) `tests/integration/columnar-payment-split/setup-db.ts` whose `beforeAll` calls the `POST` of `@/app/api/migrate-columnar-plans/route` and then of `@/app/api/migrate-columnar-payment-split/route` (throws on status ≥ 400) and removes stale `int-%` plans older than one hour; (b) `tests/integration/columnar-payment-split/helpers.ts` with `runId`/`prefix` (`int-<runId>`), `createPlan` and `putCells` calling the route handlers, and `cleanupRun`; (c) `tests/integration/columnar-payment-split/migration.int.test.ts` (`TEST_DATABASE_URL`, starts with `import './setup-db';`): old cells survive in `debit` with identical amounts, a second run changes nothing, rollback folds credit into debit with `LEAST(… , 999999999999)`, and `afterAll` re-runs the migration endpoint so the schema is migrated again for the other suites. Running the rollback script and seeding the pre-migration cells are the only direct DB writes; each carries a comment naming the missing endpoint (no endpoint writes the old schema)
- [x] T027 Create `tests/integration/columnar-payment-split/cells.int.test.ts` (starts with `import './setup-db';`, data created with the T026 helpers, `cleanupRun` in `afterAll`): create plan and cells through the routes; `PUT …/cells` upserts debit and credit independently, `"0"` deletes only that type, credit on an income row is skipped and counted

**Checkpoint**: whole existing columnar suite green with cells keyed by `cellKey` and everything in Débito; `grep -rn '\${rowId}:\${monthKey}'` over the files listed in research D3 still has matches only in files scheduled in later phases (tracked by T083).

---

## Phase 4: User Story 1 (A) — totals, navigation and view mode (Priority: P1) 🎯 MVP

**Goal**: Net/Saldo subtract only Débito, per-payment series exist, keyboard navigation and the toolbar toggle work on the rectangular grid.

**Independent Test**: unit tests prove totals by payment and debit-only Net; RTL keyboard test walks Débito ene → Crédito ene → Débito feb; toggle persists in `viewState`.

- [X] T028 [US1] Update `lib/columnar-plan/calculations.ts`: cells map keyed by `cellKey`; add `expenseByPayment: { debit, credit }` and `bySubgroupByPayment[id] = { debit, credit }`; keep `bySection.expense` as the total (debit + credit); `net[mk] = income − expenseByPayment.debit − saving`; `cumulativeBalance`, `availablePlusSaved`, `firstNegativeMonthKey` follow from `net`; `yearTotals`/`rowTotal`/`rowAverage` gain `"<id>:debit"` and `"<id>:credit"` for expense rows, `subgroup:<id>` and `expense` (plain id stays the total; income, saving, net, balance only plain id); average rounded per series (research D4)
- [X] T029 [US1] Update `lib/columnar-plan/__tests__/calculations.test.ts`: new cases for debit-only Net and Saldo, credit not reducing the balance, per-subgroup and section by payment, year totals and averages per series, 1-peso average divergence documented; old cases without credit keep their expected values (do not loosen any)
- [X] T030 [US1] Update `hooks/use-columnar-grid-navigation.ts` to positions and rename the dual-use `editableRowIds` memo in `components/columnar-plan/columnar-grid.tsx` (today it is computed there and passed to the hook as `rowIds`) to `focusableRowIds`, passed as a `focusableRowIds` option (same filter: visible, not in a collapsed section/subgroup); in the hook use `buildPositions`/`resolveCell`/`stepHorizontal`, ←/→ walk positions, ↑/↓ keep the position index, typing/Delete/Enter write only when `resolveCell(...).editable`, total/subtotal/balance rows never focusable, year-total/Total/Promedio never positions
- [X] T031 [US1] Extend `components/columnar-plan/__tests__/columnar-grid-keyboard.test.tsx` (uses `fixtures.tsx`, update fixtures to carry `paymentType`): Débito ene → Crédito ene → Débito feb order, income row jumps month to month, ↑/↓ keeps subcolumn when entering an expense row, in `total` view typing and Supr on an expense total cell do nothing while income cells stay editable
- [X] T032 [P] [US1] Create `components/columnar-plan/keyboard-shortcuts-help.tsx`: button "Atajos de teclado" opening the existing `components/ui/popover` (imported, not edited) with `data-testid="keyboard-shortcuts-help"` listing the full grid keyboard table (all existing keys plus ←/→ positions, ↑/↓, Ctrl+Shift+→ / ⌘+Shift+→, Esc during drag, Esc clears month selection, Enter/Space on "Seleccionar <mes>"); new file only — T033 renders it in the toolbar
- [X] T033 [US1] Update `components/columnar-plan/columnar-toolbar.tsx`: `ToggleGroup` from the existing `components/ui/toggle-group` (imported, not edited) with items `aria-label="Débito/Crédito"` and `"Solo total"`, `aria-pressed`, `data-testid="payment-view-toggle"`, bound to `paymentView`/`setPaymentView`; also renders `KeyboardShortcutsHelp` from T032 (only this task edits the toolbar)
- [X] T034 [P] [US1] Create `components/columnar-plan/__tests__/keyboard-shortcuts-help.test.tsx`: opens on click, lists every shortcut text including Ctrl+Shift+→ and ⌘+Shift+→
- [X] T035 [US1] Update `components/columnar-plan/__tests__/columnar-toolbar-save.test.tsx` for T033 and create `components/columnar-plan/__tests__/columnar-payment-view.test.tsx` (RTL): toggle default is "Débito/Crédito", switching calls the setter once, shows `aria-pressed`, creates no undo step, a stored `paymentView: 'total'` opens as "Solo total"
- [X] T036 [US1] Wire `paymentView`, `setPaymentView` and `focusableRowIds` through `app/simular-columnar/[id]/page.tsx` to toolbar and grid (props only; rendering is in the next phase)

**Checkpoint**: `pnpm test lib/columnar-plan hooks components/columnar-plan` green for these files.

---

## Phase 5: User Story 1 (B) — grid rendering of subcolumns (Priority: P1)

**Goal**: the grid shows Débito/Crédito per month, spanning cells for non-split rows, D/C/T summary groups and the "Solo total" view.

**Independent Test**: RTL renders a plan with both slots, checks cell values, headers, spans, tooltips, totals and read-only total cells; perf test stays under 200 ms in split mode.

- [X] T037 [US1] Update `components/columnar-plan/columnar-cell.tsx`: props `slot`/`paymentType`, `data-cell="<rowId>:<monthKey>:<slot>"`, `aria-readonly="true"` on the `total` slot of expense rows, tooltip and `aria-label` "Débito X · Crédito Y · Total Z" (comparison text appended when "Comparar con real" is on), "Cambia a Débito/Crédito para editar" on read-only total cells
- [X] T038 [US1] Update `components/columnar-plan/columnar-row.tsx`: expense rows render two cells per month in `split` and one `total` cell in `total`; non-split rows render one `td colSpan=2` per month (stored as Débito); `data-col-month="<monthKey>"` on every month `td`; `areEqual` compares only its own keys (both slots), selection and fill preview per row (research D16)
- [X] T039 [US1] Update `components/columnar-plan/columnar-grid.tsx` header to three levels: month → "Débito"/"Crédito" (`data-subcol-header="<mk>:debit|credit"`); year, Total and Promedio groups with Débito/Crédito/Total subheaders in `split` and a single column in `total`; keep collapsed-year behaviour (the year-total group also shows D/C/T when collapsed)
- [X] T040 [US1] Update `components/columnar-plan/columnar-total-cells.tsx`: Débito/Crédito/Total read-only subcolumns for year/Total/Promedio (`data-col-year`, `data-subcol`, `data-col-summary`, `data-year-total="<id>:<year>"`, `data-row-total`, `data-row-average` with `…:debit`/`…:credit` ids for split rows), single `colSpan=3` value on non-split rows, never focusable
- [X] T041 [US1] Update `components/columnar-plan/columnar-totals-footer.tsx`: subgroup and `Gastos` aggregate rows show D/C per month (`data-aggregate="expense:debit"` etc. with `data-month`), income/saving/net/balance rows span both subcolumns; Neto del mes and Saldo acumulado use the debit-only values from `PlanTotals`
- [X] T042 [P] [US1] Update `components/columnar-plan/__tests__/columnar-cell.test.tsx`: debit and credit cells, read-only total cell (`aria-readonly`, tooltip text), tooltip "Débito X · Crédito Y · Total Z" asserted with `toEqual`/exact text
- [X] T043 [US1] Create `components/columnar-plan/__tests__/columnar-grid-split.test.tsx`: three-level header, two cells per month on expense rows, one spanning cell on income/saving rows, D/C/T groups for year/Total/Promedio and for a collapsed year, subgroup and section subtotals per subcolumn, "Solo total" shows one column with debit + credit, Neto and Saldo exclude credit; committing a Crédito value updates the row tooltip total and the subgroup/section subtotals in the same render (no async step)
- [X] T044 [P] [US1] Update `components/columnar-plan/__tests__/columnar-grid-collapse.test.tsx` and `columnar-grid-negatives.test.tsx` to the new keys and headers (same behaviour pinned, none skipped or relaxed)
- [X] T045 [US1] Update `components/columnar-plan/__tests__/columnar-grid-perf.test.tsx` to split mode (60 months × 80 rows ⇒ up to 9 600 editable cells); the threshold stays 200 ms; if it fails, memoise per-cell props — do not add virtualization (needs approval)
- [X] T046 [US1] Update `app/simular-columnar/[id]/page.tsx` so the edit callback passes `paymentType` from the resolved slot (`resolveCell(...).storage`) and the persisted `paymentView` restores on load

**Checkpoint**: visual flow of quickstart §2 steps 1–5 and 7 works in the browser with real data entry.

---

## Phase 6: User Story 1 (C) — paste, row/month actions, compare and export (Priority: P1)

**Goal**: every existing action respects the subcolumn; comparison and export are split.

**Independent Test**: unit tests for each pure module; RTL for row menu dialogs; quickstart §2 steps 6, 8–10.

- [X] T047 [US1] Update `lib/columnar-plan/paste-parse.ts`: `planPaste(block, anchorPosition, rows, positions, opts)` maps block column j to `positions[c0 + j]` (visible positions only; collapsed years contribute none); editable slot → change and `pasted += 1`; credit position of a non-split row, `total` slot of an expense row, and out-of-grid → `skipped += 1`; message stays "N celdas pegadas, M omitidas"
- [X] T048 [US1] Update `lib/columnar-plan/__tests__/paste-parse.test.ts`: 2×4 block at Débito ene lands on D ene, C ene, D feb, C feb; credit position on income row discarded and counted; total view discards expense totals; block wider than remaining positions drops the overflow; hidden subcolumns/collapsed years are not mapped
- [X] T049 [US1] Update `lib/columnar-plan/fill-actions.ts` row/month actions with explicit slots: `fillRight(rowId, fromMonthKey, slots, monthKeys, cells)`, `copyToMonths(rowId, sourceMonthKey, targets, slots, cells)`, `increaseRow({ …, slots })` (each slot uses its own source value; increase rounds each slot to the peso independently), `duplicateMonth`/`clearMonth` iterate `PAYMENT_TYPES` for every row; all emit `CellChangeRecord` with `paymentType`
- [X] T050 [US1] Update `lib/columnar-plan/__tests__/fill-actions.test.ts` for T049: credit source only changes credit targets, total-view source acts on both slots with their own values, increase rounding per slot (total may differ by 1 peso), duplicate/clear month copy and clear both slots
- [X] T051 [US1] Update `components/columnar-plan/row-actions-menu.tsx`, `copy-to-months-dialog.tsx` and `increase-dialog.tsx`: derive `slots` from the selected cell in the row (else Débito) via `resolveCell(...).storage`, show "Subcolumna: Débito/Crédito/Ambas" in each dialog, one undo step per action
- [X] T052 [US1] Add RTL tests for T051 in `components/columnar-plan/__tests__/row-actions-menu.test.tsx` (new): label shows the affected subcolumn, Rellenar/Copiar/Incremento from a Crédito cell change only Crédito, from a total cell change both
- [X] T053 [US1] Create `lib/columnar-plan/actual-amounts.ts` (imports `sql` from `@/lib/db`): `fetchBudgetsByPaymentType(periodIds)`, `fetchActualSpendingByPaymentType(periodIds)` returning `{ periodId, categoryId, paymentType, amount }[]`, `fetchIncomeTotals(periodIds)`, `fetchIncomesByDescription(periodId)`; bucket `CASE WHEN x.payment_method = 'credit' THEN 'credit' ELSE 'debit' END`; spending filter `(e.pending IS NULL OR e.pending = false) AND e.destination_fund_id IS NULL`; no conditional WHERE (period ids always given)
- [X] T054 [US1] Create `lib/columnar-plan/__tests__/actual-amounts.test.ts` with `sql` mocked: SQL text contains the CASE and the pending/transfer filter, rows map to the typed result, `NULL`/unknown method lands in debit, empty period list returns `[]`
- [X] T055 [US1] Update `app/api/columnar-plans/[id]/actuals/route.ts` to call `actual-amounts.ts` (delete the inline SQL) and return `categories[] = { categoryId, budgetDebit, budgetCredit, spentDebit, spentCredit }` plus `incomeTotal`, `warnings`; update `app/api/columnar-plans/__tests__/actuals.test.ts` (full-body `toEqual`; `404 { error: "Plan no encontrado", code: "PLAN_NOT_FOUND" }`, `500 { error: "Error interno del servidor", code: "INTERNAL" }`)
- [X] T056 [US1] Update `lib/columnar-plan/compare.ts` (`byCell: Map<cellKey(row, mk, slot), ActualCell>` for `debit|credit|total`, `diff = simulated(slot) − budget(slot)`, total slot = sums, income one value) and `lib/columnar-plan/__tests__/compare.test.ts`; render per-slot comparison blocks (`data-compare="<rowId>:<mk>:<slot>"`) in `columnar-cell.tsx` and update `components/columnar-plan/__tests__/columnar-compare.test.tsx`
- [X] T057 [US1] Update `lib/columnar-plan/export-model.ts` (leaf columns `{ kind, monthKey?, year?, slot, label }` with labels `"ene 2027 Débito"`, `"ene 2027 Crédito"`, `"ene 2027 Total"`, `"Total 2027 Débito"`, …, `"Total Débito"`, `"Promedio Débito"`; `ExportRow.values` aligned with all leaves, `total`/`average` fields removed; split rows fill D/C/T, non-split rows and footer rows fill only Total; export is always split regardless of the screen toggle), `lib/excel-export-utils.ts` (`generateColumnarPlanExcel` only: loop over `values`), and `lib/columnar-plan/__tests__/export-model.test.ts` (full `toEqual` on columns and rows); wire the export call in `app/simular-columnar/[id]/page.tsx`

**Checkpoint**: US1 complete and independently testable; MVP can stop here. `pnpm test lib/columnar-plan hooks components/columnar-plan app/api/columnar-plans` green.

---

## Phase 7: User Story 2 — preload from real spending (Priority: P2)

**Goal**: new "Gastos reales de un periodo" source, all sources split by payment type, dialog preview and replace rules per subcolumn.

**Independent Test**: route test returns debit/credit buckets excluding pending and transfers; RTL dialog applies a preload with the right slot values, fila nueva, "N celdas con valor quedarán en 0", and one undo step.

- [X] T058 [US2] Update `app/api/columnar-plans/[id]/preload-source/route.ts`: `type=simulation|period|period_actuals`; categories become `{ categoryId, categoryName, debit, credit }` decimal strings; `simulation` debit = `efectivo − ahorro_efectivo`, credit = `credito − ahorro_credito`, each clamped ≥ 0 with warning `NEGATIVE_CLAMPED:<categoryId>:<paymentType>`; `period` uses `fetchBudgetsByPaymentType`; `period_actuals` uses `fetchActualSpendingByPaymentType`; incomes for `period`/`period_actuals` from `fetchIncomesByDescription`; a category appears when it has either bucket (missing bucket `"0"`), ordered by `categoryName`
- [X] T059 [US2] Update `app/api/columnar-plans/__tests__/preload-source.test.ts` (`sql` mocked): the three types return the contract payload with `toEqual`; the scenario 30 000 cash + 20 000 debit + 40 000 credit + 10 000 pending + 5 000 transfer returns `debit "50000"`, `credit "40000"`; unknown `type` → `400 { error: <zod message>, code: "VALIDATION", field: "type" }`; empty `sourceId` → `400 … field: "sourceId"`; bad id/not found → `404 { error: "Fuente de precarga no encontrada", code: "SOURCE_NOT_FOUND" }`; bad plan → `404 PLAN_NOT_FOUND`; `500 INTERNAL`
- [X] T060 [US2] Update `lib/columnar-plan/preload-mapping.ts`: `SlotAmounts { debit, credit }` in cents; `PreloadSource.categories[].amounts`; preview items carry `amounts` (incomes credit always 0); `buildPreloadChanges` writes per slot: expense item debit and credit, income item debit only, Ahorros never touched; `replace` sets each slot to the source including 0, unmatched expense rows → 0 in both slots, unmatched income rows → 0 in debit; `fillEmpty` evaluates each slot with `before === 0`; add `countCellsToZero(changes) = changes.filter(c => c.before > 0 && c.after === 0).length` replacing `countUnmatchedRows`
- [X] T061 [US2] Update `lib/columnar-plan/__tests__/preload-mapping.test.ts`: replace with credit 0 clears an existing credit, unmatched expense row zeroes both slots, income only debit, Ahorros untouched, fill-empty per slot (Débito kept, Crédito filled), `countCellsToZero` counts matched and unmatched rows from the same changes, `month` source copies both slots
- [X] T062 [US2] Update `components/columnar-plan/preload-dialog.tsx`: `data-testid="preload-source-type"` select with options in order "Presupuesto de un periodo" (`period`, the former "Periodo real"), "Gastos reales de un periodo" (`period_actuals`), "Simulación", "Otro mes del mismo plan"; Desde/Hasta and modes "Reemplazar todo"/"Solo celdas vacías" unchanged; preview columns Origen · Destino · Débito · Crédito for expense items (single amount for incomes; `data-preload-amount="<key>:debit|credit"`); replace warning "N celdas con valor quedarán en 0" computed with `countCellsToZero` over the same changes `onApply` sends, recomputed on preview/mode/range changes; empty source shows "No hay valores que aplicar"; new rows announced and created as with the other sources
- [X] T063 [US2] Update `components/columnar-plan/__tests__/preload-dialog.test.tsx`: option labels and order, the rename, selecting `period_actuals` calls the API client with that type, D/C preview amounts, "Solo vacías" keeps Débito and fills Crédito, replace warning count equals the number of changes with `before > 0 && after === 0`, empty-source message, new-row announcement, `onApply` receives the exact changes (`toEqual`) and a single undo step
- [X] T064 [US2] Create `hooks/__tests__/use-columnar-plan-preload.test.ts` (hook-level): applying preload changes with `createRows` is one undo step and one `PUT …/cells`; undo restores values per slot
- [X] T065 [US2] Add preload coverage to `tests/integration/columnar-payment-split/cells.int.test.ts`: apply a preload-shaped batch (debit+credit with `createRows`) through `PUT …/cells`, reload, assert both slots persisted

**Checkpoint**: US2 testable on its own (quickstart §3). `pnpm test app/api/columnar-plans lib/columnar-plan components/columnar-plan` green.

---

## Phase 8: User Story 3 (A) — pure fill logic and month selection (Priority: P2)

**Goal**: tested pure core for the fill plus month-column selection in the grid.

**Independent Test**: unit tests for `fillSourcesFromSelection`, `resolveDropMonth`, `planFill`, `fillToEnd`; RTL for month selection.

- [X] T066 [US3] Add to `lib/columnar-plan/fill-actions.ts` the types `FillSource` (`range` with `rowIds`+`positions`, or `month`), `DropTarget` (`month`, `year`, `summary`), `FillPlan { changes, targetMonthKeys, collapsedChanged }` and `fillSourcesFromSelection(source, rows, paymentView)` → `{ rowId, paymentType, sourceMonthKey }[]` (rightmost selected cell per row and slot; non-split rows copy their single value; a `total` slot yields both slots from their own sources; `month` source covers every focusable row, both slots, in both views)
- [X] T067 [US3] Add `resolveDropMonth(dropTarget, planMonthKeys)` (month → itself; year total any slot → last plan month of that year; Total/Promedio or beyond the plan → last plan month; left of or equal to the source → `null`) and `planFill({ source, lastSelectedMonthKey, dropMonthKey, rows, planMonthKeys, cells, collapsedYears, paymentView })` in `lib/columnar-plan/fill-actions.ts`: targets are plan months in `(lastSelectedMonthKey, dropMonthKey]` including collapsed years, `rows` is the caller's `focusableRowIds` list from T030 (the pure function does not re-derive visibility), empty source (0) copied, only differing cells become changes, `collapsedChanged` counts changes in collapsed years, no pattern repetition; add `fillToEnd` = `planFill` with `dropMonthKey` = last plan month
- [X] T068 [US3] Extend `lib/columnar-plan/__tests__/fill-actions.test.ts` with: single Crédito cell fills only Crédito; 3-row range gets each row's own value; month source fills both slots of every focusable row; Crédito ene → Débito feb selection (Crédito from ene, Débito from feb, targets from mar); skip of hidden/collapsed/aggregate rows; collapsed-year months included and counted; year-subcolumn drop resolves to the last month of that year keeping the source slot; drop left of/at source → `null` and no changes; empty source over empty targets → `changes: []`; `toEqual` on the full `FillPlan`
- [X] T069 [US3] Update `hooks/use-columnar-plan.ts` with `applyFill(plan)` (needs the `FillPlan` type from T066–T067) that does nothing when `changes` is empty (no undo step, nothing enqueued) and otherwise applies all changes as one undo step labelled "Rellenar con tirador" through the existing autosave; generalise the paste-result state into an action result ("N celdas rellenadas" + " · M en años colapsados" when M > 0); add tests in `hooks/__tests__/use-columnar-plan-fill.test.ts` (new): one undo step, undo restores every cell, empty plan creates no step and no autosave enqueue
- [X] T070 [US3] Update `hooks/use-columnar-grid-navigation.ts` with month selection state: `selectedMonthKey`, `selectMonth(monthKey)`, `clearMonthSelection()`; Esc clears it, focusing a cell clears it; expose the current selection as a `FillSource` (cell, range or month) for the handle and the keyboard shortcut
- [X] T071 [US3] Update `components/columnar-plan/columnar-grid.tsx` header: month label becomes a button "Seleccionar <mes>" (`data-month-select="<monthKey>"`; click or Enter/Space selects the whole month column) and cells of that column get `data-month-selected="true"`; keep the "⋯" month menu as is
- [X] T072 [US3] Update `components/columnar-plan/columnar-row.tsx`/`columnar-cell.tsx` to forward `data-month-selected` and accept a `fillPreview: { rowIds, slots, fromMonthKey, toMonthKey } | null` prop that sets `data-fill-target="true"` (dashed outline) on cells inside it; `areEqual` compares the preview only for the row's own id
- [X] T073 [US3] Add RTL tests in `components/columnar-plan/__tests__/columnar-grid-month-select.test.tsx` (new): button label, click/Enter/Space select the month, `data-month-selected` on both subcolumns, Esc clears, focusing a cell clears

**Checkpoint**: pure fill logic and month selection green; no drag yet.

---

## Phase 9: User Story 3 (B) — fill handle, drag and keyboard alternative (Priority: P2)

**Goal**: the visible handle, native pointer-event drag with preview/tooltip/Escape, Ctrl/⌘+Shift+→, and the action result bar.

**Independent Test**: RTL drives `pointerDown/Move/Up` with an injected column resolver; quickstart §4 in the browser.

- [X] T074 [US3] Create `hooks/use-columnar-fill-drag.ts`: native Pointer Events state machine (`pointerdown` primary button and `pointerType !== 'touch'` → `setPointerCapture`; `pointermove` throttled with `requestAnimationFrame`; injected `resolveColumnAt(x, y)` defaulting to `document.elementFromPoint` → `closest('[data-col-month],[data-col-year],[data-col-summary]')`; `resolveDropMonth` for the preview; `pointerup` commits through `planFill` → `applyFill`; `pointercancel`, `lostpointercapture` without `pointerup` and a document `keydown` Escape listener (active only during the drag) cancel without changes; horizontal auto-scroll per frame within 40 px of the grid container edges)
- [X] T075 [US3] Create `hooks/__tests__/use-columnar-fill-drag.test.ts` with `requestAnimationFrame` fakes and a stubbed resolver: preview range and "Hasta" month while moving, commit on `pointerup`, no commit on left/same-month drop, Escape and `pointercancel` cancel with no changes, touch pointers ignored, a single `applyFill` call per drag
- [X] T076 [US3] Create `components/columnar-plan/fill-handle.tsx`: 8×8 px `<div role="presentation" data-testid="fill-handle">` absolutely positioned at the bottom-right of the bottom-right cell of the selection (or of the last focusable row of a selected month column; the host cell gets `relative`); rendered only when navigation is enabled (≥ 768 px), the selection contains at least one editable cell and no drag is running; never on total/subtotal/balance rows
- [X] T077 [US3] Add the floating tooltip in `components/columnar-plan/columnar-grid.tsx` (`data-testid="fill-tooltip"`, `role="status"`, text "Hasta: <formatMonthLabel(dropMonthKey)>", e.g. "Hasta: mar 2028"), wire `fillPreview` from the drag hook to the rows, add `data-col-month`/`data-col-year`+`data-subcol`/`data-col-summary` drop attributes if not already present, and render the handle
- [X] T078 [US3] Update the action-result bar in `components/columnar-plan/columnar-grid.tsx` to `data-testid="action-result"` (`role="status"`, `paste-result` kept as alias) showing paste messages unchanged and fill messages "N celdas rellenadas" + " · M en años colapsados" when M > 0; nothing is shown when no cell changed
- [X] T079 [US3] Update `hooks/use-columnar-grid-navigation.ts` keyboard: Ctrl+Shift+→ (⌘+Shift+→ on macOS) in selection mode calls `fillToEnd` for the current selection (cell, range or month), checked **before** the Shift+Arrow range-extension branch, no-op in edit mode; Esc with a month selected clears it
- [X] T080 [US3] Create `components/columnar-plan/__tests__/fill-handle.test.tsx` (RTL, `fireEvent.pointerDown/Move/Up`, stubbed resolver): handle appears on the focused cell, hidden below 768 px / for touch / on aggregate rows; Crédito ene 80 000 dragged to abr → `data-fill-target` on Crédito feb–abr only, tooltip "Hasta: abr <año>", after release Crédito feb–abr = 80 000 and Débito unchanged; 3-row range copies each row's value; month selected from the header copies both slots of all focusable rows to the dropped month; year-subcolumn drop ends at the last month of that year and keeps the source slot; Escape mid-drag leaves values and preview untouched
- [X] T081 [US3] Add tests in `components/columnar-plan/__tests__/columnar-grid-fill-keyboard.test.tsx` (new): Ctrl+Shift+→ and ⌘+Shift+→ fill to the last plan month with the same rule as the drag and win over Shift+→ range extension; no-op while editing; one Ctrl+Z restores every cell; result bar shows "N celdas rellenadas" and the collapsed-year suffix; a fill that changes nothing shows no message and creates no undo step
- [X] T082 [US3] Add persistence for fill to `tests/integration/columnar-payment-split/cells.int.test.ts`: a fill-shaped batch of debit/credit changes across many months (including a 24 000-change batch boundary case within the existing limit) is accepted in one `PUT …/cells` and survives a reload

**Checkpoint**: US3 complete; quickstart §4 passes in the browser.

---

## Phase 10: Polish, docs, gates and browser specs

**Purpose**: audit, documentation, shared-file notes, scoped checks on the touched files and the blocked browser specs. The full gate (`pnpm check`, whole `pnpm test`) is run by the gate reviewer after implementation, not by the implementer.

- [X] T083 Grep audit: `grep -rn '\${rowId}:\${monthKey}\|`${.*}:${.*}`' lib/columnar-plan hooks components/columnar-plan app/simular-columnar` finds no remaining cell-key literal; every hit is replaced by `cellKey`/`domCellId`/`parseCellKey` (research D3 risk)
- [X] T084 [P] Create `docs/feat-columnar-debit-credit-fill.md`: design summary (payment type in the PK, rows that split, debit-only Net/Saldo, positions model, "Solo total" toggle, actuals helper and sources, fill rules), the full keyboard table including Ctrl/⌘+Shift+→, the migration and rollback consequence (Net/Saldo change after rollback), known limits (no touch drag, no Excel series pattern, preload undo does not remove created rows)
- [X] T085 [P] Update `README.md` migration list with `curl -b /tmp/sesion -X POST http://localhost:3000/api/migrate-columnar-payment-split` and add one line in `docs/feat-simulacion-columnar.md` linking to `docs/feat-columnar-debit-credit-fill.md`
- [X] T086 Run only the tests of the areas this feature touches: `pnpm test lib/columnar-plan hooks components/columnar-plan app/api/columnar-plans app/api/migrate-columnar-payment-split types/__tests__/columnar-plan.test.ts` and `pnpm exec jest -c jest.integration.config.js tests/integration/columnar-payment-split` (without `TEST_DATABASE_URL`, report it as open item O1). Fix only regressions caused by this feature; existing columnar tests are updated to the new shape, never deleted, skipped or relaxed. Do not run the whole suite or `pnpm check`
- [X] T087 Lint and type-check the touched files only: `pnpm exec next lint --file <each touched .ts/.tsx>`, `pnpm exec prettier --check <touched files>`, and `npx tsc --noEmit` filtered to the touched paths (`| grep -E 'lib/columnar-plan|hooks/use-columnar|components/columnar-plan|app/api/columnar-plans|app/api/migrate-columnar-payment-split|app/simular-columnar|types/columnar-plan|lib/excel-export-utils'`); nothing new is reported (pre-existing failures elsewhere are not fixed)
- [X] T088 Write the hand-off for the gate reviewer in the final summary: the list of touched files, the commands and results of T086–T087, and the open items (O1: `test:e2e` red and persistence suite without `TEST_DATABASE_URL`). Do not run `pnpm check`; the gate reviewer runs it (constitution I)
- [ ] T089 Run the migration locally (quickstart §1): `POST /api/migrate-columnar-payment-split` twice, confirm existing plans keep identical cell counts and amounts under `paymentType: "debit"` and `cells.credit = 0`
- [ ] T090 Walk quickstart §2–§4 in the browser (`pnpm dev`, password `123`): split values, per-subcolumn paste/undo/reload, preload from real spending, drag the handle on a cell and on a full month, undo, reload and confirm persistence; note anything that cannot be verified
- [ ] T091 [P] [BLOCKED-O1] Create `tests/e2e/columnar-debit-credit-fill/debit-credit-split.spec.ts` (desktop + phone + axe): US1 flow of quickstart §2 including reload persistence and the "Solo total" toggle restore. Do not install Playwright/axe; leave unchecked and report
- [ ] T092 [P] [BLOCKED-O1] Create `tests/e2e/columnar-debit-credit-fill/actuals-preload.spec.ts` (desktop + phone + axe): US2 flow of quickstart §3. Do not install dependencies; leave unchecked and report
- [ ] T093 [P] [BLOCKED-O1] Create `tests/e2e/columnar-debit-credit-fill/fill-handle.spec.ts` (desktop + axe; phone asserts the handle is absent): US3 flow of quickstart §4 including Escape cancel, single undo, Ctrl/⌘+Shift+→ and reload. Do not install dependencies; leave unchecked and report
- [X] T094 Review the diff: `git diff --stat main...` and list in the final summary every file outside the feature's own directories (`lib/excel-export-utils.ts` [`generateColumnarPlanExcel` only], `package.json`, `scripts/check.mjs`, `jest.integration.config.js`, `README.md`, `docs/feat-simulacion-columnar.md`) with its reason, plus every file that is not product code or tests; confirm `context/budget-context.tsx`, `components/ui/*`, `lib/db.ts`, layout/providers and `migrate-columnar-plans` are untouched; do not commit

---

## Dependencies & Execution Order

- **Phase 1** → **Phase 2** → **Phase 3**: strictly sequential; Phases 2 and 3 block every story.
- **Phase 4 → 5 → 6** (US1): sequential. 4 gives totals/navigation/toggle; 5 renders; 6 needs both (paste uses positions, compare/export use per-slot totals).
- **Phase 7 (US2)** needs Phase 6's `actual-amounts.ts` (T053–T054) and the split cells; independent of Phase 8–9.
- **Phase 8 → 9 (US3)** need Phases 4–5 (positions, rendering, `data-col-*` attributes); independent of Phase 7, so 7 and 8–9 may be done in either order.
- **Phase 10** after all story phases; T091–T093 are independent of each other but blocked by O1.

### Parallel opportunities

- Phase 2: T004, T005, T006, T008 and T013/T014 touch different files.
- Phase 3: T016/T017 and T018/T019 are independent pure modules.
- Phase 4: T032/T034 (shortcuts help) are independent of the grid work; T033 renders the component, so it runs after T032.
- Phase 5: T042 and T044 are independent test files.
- Phase 10: T084, T085 and T091–T093.

## Implementation Strategy

1. **MVP**: Phases 1–6 (US1). The plan works with Débito/Crédito, "Solo total", debit-only Net, split paste/actions/compare/export, all values persisted. Stop and validate with quickstart §1–§2.
2. **Increment 2**: Phase 7 (US2) — preload from real spending. Validate quickstart §3.
3. **Increment 3**: Phases 8–9 (US3) — fill handle and keyboard. Validate quickstart §4.
4. **Close**: Phase 10 — docs, audits, scoped tests/lint/tsc on touched files, shared-file report. The full gate (`pnpm check`) is run afterwards by the gate reviewer. Browser specs stay pending until the user approves O1.

## Notes

- Constraints quoted from data-model.md are inside the tasks that create them (T004, T005, T009, T011).
- Every phase has 15 tasks or fewer (Phase 1: 3, 2: 12, 3: 12, 4: 9, 5: 10, 6: 11, 7: 8, 8: 8, 9: 9, 10: 12).

---

## Phase 11: Convergence

- [X] T095 Replace the hand-built cell key `` `${rowId}:${mk}:debit` `` in the no-selection fallback of `sourceFor` in `hooks/use-row-menu-renderer.tsx` (line ~69) with `cellKey(rowId, mk, 'debit')` from `lib/columnar-plan/cell-key.ts`, and add a case to `hooks/__tests__/use-row-menu-renderer.test.tsx` pinning that fallback (no selection in the row ⇒ first month with a Débito value, slots `['debit']`) per plan: cell-key rule / T083 (partial)
