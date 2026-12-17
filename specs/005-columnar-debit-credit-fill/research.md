# Research: Columnar plan with Debit/Credit, actuals preload and fill handle

Phase 0 of `/speckit-plan`. Every open point of the Technical Context is
resolved here. Decisions build on `specs/001-simulacion-columnar/research.md`
(R1–R18); numbering here restarts at **D1** to avoid confusion.

---

## D1 — Schema: `payment_type` in the cell primary key

**Decision**: `ALTER TABLE columnar_plan_cells ADD COLUMN IF NOT EXISTS
payment_type VARCHAR(6) NOT NULL DEFAULT 'debit'` with
`CHECK (payment_type IN ('debit','credit'))`, then replace the primary key
`(row_id, month_key)` by `(row_id, month_key, payment_type)`. The `ADD COLUMN …
DEFAULT 'debit'` backfills every existing cell as Debit in the same statement
(FR-002, SC-001). The PK swap runs inside one `DO $$ … $$` block that first
reads `pg_index`/`pg_attribute` and only acts when the current PK does not
already include `payment_type`, so the endpoint is idempotent. The `DEFAULT
'debit'` is kept after the migration: an insert that omits the column (an old
tab still open during deploy) stays valid.

Files: `scripts/create-columnar-payment-split-migration.sql`,
`scripts/rollback-columnar-payment-split.sql`,
`scripts/columnar-payment-split-migration-README.md`,
`app/api/migrate-columnar-payment-split/route.ts` (`POST` runs it, `GET` → 405
like `migrate-columnar-plans`). The response reports
`{ success, message, cells: { debit, credit } }` (counts after the migration)
so the local check "existing plans keep their values in Debit" is a single
call (quickstart §1).

The base migration `migrate-columnar-plans` is **not** edited: a fresh
environment runs `migrate-columnar-plans` then `migrate-columnar-payment-split`,
which is the repo's pattern for incremental schema changes.

**Rollback**: fold Credit into Debit so no money disappears from the plan
(`debit = LEAST(debit + credit, 999999999999)`, credit-only cells become debit),
delete Credit rows, drop the 3-column PK, drop the column, restore
`PRIMARY KEY (row_id, month_key)`. Documented consequence: Net and Saldo
acumulado change after a rollback, because credit then counts as debit.

**Alternatives rejected**: a second table `columnar_plan_credit_cells`
(duplicates every reader and writer, two upserts per batch); a JSONB
`{debit, credit}` per cell (breaks the sparse "0 deletes the row" contract and
the `amount > 0` check); a nullable `credit_amount` column (two amounts per row
contradict the requested PK change).

## D2 — Which rows split

**Decision** (clarified): only `section = 'expense'` rows have a Credit cell.
Income and Saving rows store their single value as `debit`. The rule is
enforced in three places so it cannot drift:

1. `PUT …/cells`: a `credit` change on a non-expense row is dropped by the
   `valid` CTE (joins `columnar_plan_rows.section`) and counted in `skipped`.
2. `isSplitRow(row)` in `lib/columnar-plan/cell-key.ts` is the only client-side
   predicate; grid, paste, fill, preload and export call it.
3. Migration/rollback never create credit cells.

## D3 — One cell-key helper

**Decision**: new pure module `lib/columnar-plan/cell-key.ts`:

```ts
// PaymentType and PAYMENT_TYPES are defined once in types/columnar-plan.ts
export { PAYMENT_TYPES, type PaymentType } from '@/types/columnar-plan';
export type CellSlot = PaymentType | 'total';
export const cellKey = (rowId, monthKey, paymentType) => `${rowId}:${monthKey}:${paymentType}`;
export function parseCellKey(key): { rowId; monthKey; slot } | null;
export const isSplitRow = (row) => row.section === 'expense';
```

`use-columnar-autosave.ts` re-exports `cellKey` from there (no second
definition). Every `` `${rowId}:${monthKey}` `` literal in the feature
(`calculations`, `fill-actions`, `compare`, `paste-parse`, `preload-mapping`,
`export-model`, `columnar-row`, `columnar-cell`, `use-columnar-plan`,
`use-columnar-grid-navigation`) is replaced by the helper; a unit test pins the
format, and a grep audit in the tasks guarantees no literal survives.

`CellChangeRecord` gains `paymentType: PaymentType`, so undo/redo, autosave
queue keys and pruning are per subcolumn for free. Reducer side effects that
matched keys by string shape are rewritten with `parseCellKey`:
`ROW_REMOVED` (prefix `rowId:` still works but is replaced for clarity) and
`PLAN_UPDATED` month removal (the `endsWith(':<mk>')` test **breaks** with the
new format and must use `parseCellKey(key).monthKey === mk`).

`data-cell` becomes `rowId:monthKey:slot`. `slot = 'total'` exists only on
focusable read-only cells (expense rows in "Solo total"); it is never a storage
key.

## D4 — Totals and Net

**Decision**: `computePlanTotals` keeps its signature (cells map keyed by
`cellKey`) and adds per-payment series:

- `bySection.expense` stays the **total** (debit + credit) — the section row
  still shows total expense (FR-005).
- New `expenseByPayment: { debit: ByMonth; credit: ByMonth }` and
  `bySubgroupByPayment: Record<subgroupId, { debit; credit }>`.
- `net = income − expenseByPayment.debit − saving` (FR-005, same as `/simular`
  where `balance -= efectivo − ahorro_efectivo`). `cumulativeBalance`,
  `availablePlusSaved` and `firstNegativeMonthKey` follow from `net`.
- Row/aggregate totals use a series id helper `seriesId(id, slot?)`:
  `yearTotals`, `rowTotal`, `rowAverage` gain entries `"<id>:debit"` and
  `"<id>:credit"` for every expense row, every subgroup and `expense`; the
  plain `"<id>"` entry stays the total. Income, saving, net and balance rows
  only have the plain id.

Average keeps R8 (rounded per series). Debit avg + Credit avg may differ from
Total avg by one peso; documented, not reconciled.

## D5 — Grid positions (rectangular grid, focusable vs editable)

**Decision**: new pure module `lib/columnar-plan/grid-positions.ts` defines the
horizontal model the navigation, paste and fill share:

- `paymentView = 'split'`: every visible month contributes **two positions**
  `{ monthKey, slot: 'debit' }`, `{ monthKey, slot: 'credit' }`.
- `paymentView = 'total'`: one position `{ monthKey, slot: 'total' }`.
- `resolveCell(row, position, paymentView)` → `{ rowId, monthKey, slot,
  storage: PaymentType[] , editable: boolean }`:
  - split + expense row: storage `[slot]`, editable.
  - split + non-split row: both positions resolve to storage `['debit']`
    (same DOM cell, `colSpan=2`); editable only through the debit position —
    the credit position is "the same cell" for navigation and a **discard**
    target for paste (FR-008).
  - total + expense row: slot `total`, storage `['debit','credit']`,
    **not editable** (FR-006) but focusable.
  - total + non-split row: storage `['debit']`, editable.
- `stepHorizontal(row, posIndex, ±1)` skips positions that resolve to the same
  DOM cell, so ←/→ on an Income row jumps to the neighbour month (FR-007).
  ↑/↓ keep `posIndex`, so entering an expense row from an income row keeps the
  subcolumn.

The hook receives `focusableRowIds` (visible, not in collapsed
section/subgroup; replaces today's dual-use `editableRowIds`) and asks
`resolveCell(...).editable` before typing, Delete or paste writes. Total,
subtotal and balance rows are never focusable (unchanged).

Year-total, Total and Promedio columns are **not positions**: read-only, not
focusable, never paste targets (FR-004).

## D6 — Paste over positions

**Decision**: `planPaste(block, anchorPosition, rows, positions, opts)` maps
block column *j* to `positions[c0 + j]` (visible positions only; collapsed
years contribute none, FR-008). Per value:

| Resolved target | Result |
|---|---|
| editable storage slot | change (if different) and `pasted += 1` |
| credit position of a non-split row (split view) | `skipped += 1` |
| `total` slot of an expense row (total view) | `skipped += 1` |
| out of grid | `skipped += 1` (unchanged) |

Message unchanged: "N celdas pegadas, M omitidas".

## D7 — Row actions and month actions per subcolumn

**Decision**: the pure functions in `fill-actions.ts` take the storage slots
explicitly:

- `fillRight(rowId, fromMonthKey, slots, monthKeys, cells)`,
  `copyToMonths(rowId, sourceMonthKey, targets, slots, cells)`,
  `increaseRow({ …, slots })`: for each slot, copy/increase **that** slot's own
  source value. The caller derives `slots` from the source cell:
  `resolveCell(...).storage` → `['credit']` for a Credit cell, `['debit']` for
  Debit/income, `['debit','credit']` for a total cell in "Solo total"
  (FR-009). Increase rounds each slot to the peso independently.
- `duplicateMonth` / `clearMonth` iterate `PAYMENT_TYPES` for every row (credit
  of non-split rows is always 0, so no extra branch).
- `POST …/months` `duplicateToNext` copies all payment types (SQL copies the
  column), and `DELETE …/months` already deletes by month.

The row menu ("⋯") needs the source subcolumn: it opens from the row header,
so it uses the grid's current selection when it is in that row, else Debit;
the dialogs show "Subcolumna: Débito/Crédito/Ambas" so the user sees which one
is affected.

## D8 — Fill handle: pure core

**Decision**: new functions in `lib/columnar-plan/fill-actions.ts`:

```ts
type FillSource =
  | { kind: 'range'; rowIds: string[]; positions: GridPosition[] } // cell or block
  | { kind: 'month'; monthKey: MonthKey };                       // header selection

fillSourcesFromSelection(source, rows, paymentView)
  → { rowId; paymentType; sourceMonthKey }[]   // rightmost selected cell per row+slot
resolveDropMonth(dropTarget, planMonthKeys)
  → MonthKey | null   // month → itself; year total (any slot) → last plan month of that year;
                      // Total/Promedio or beyond → last plan month; left/same → null
planFill({ source, lastSelectedMonthKey, dropMonthKey, rows, planMonthKeys,
           cells, collapsedYears, paymentView })
  → { changes: CellChangeRecord[]; collapsedChanged: number; targetMonthKeys }
```

Rules encoded (FR-018…FR-022):

- Targets are **plan months** in `(lastSelectedMonthKey, dropMonthKey]`, so
  months of collapsed years in range are included; `collapsedChanged` counts
  changes whose month's year is collapsed.
- Rows: only `focusableRowIds` (skips hidden, collapsed section/subgroup and
  aggregate rows — same rule as paste). For `kind: 'month'`, all focusable
  rows, both payment types (debit only for non-split rows), in both views.
- Slots: a Debit or Credit position fills that slot only; a non-split row
  copies its single value; a `total` slot fills both slots from their own
  sources.
- Empty source (0) is copied. Only differing cells become changes; `changes =
  []` ⇒ caller creates no undo step and enqueues nothing.
- Multi-column selection: per row and slot, the rightmost selected cell of that
  slot is the source; targets start after the last selected month. No pattern
  repetition.

`fillToEnd` (keyboard) is `planFill` with `dropMonthKey = last plan month`.

## D9 — Fill handle: interaction

**Decision**: new component `components/columnar-plan/fill-handle.tsx` and
hook `hooks/use-columnar-fill-drag.ts`. Native Pointer Events only
(FR-025, no dependency):

- The handle is an 8×8 px `<button>`-less `<div role="presentation">` absolutely
  positioned at the bottom-right of the bottom-right cell of the selection (or
  of the last focusable row of a selected month column). The cell gets
  `relative` positioning. Rendered only when nav is enabled (≥ 768 px), the
  selection contains at least one editable cell, and no drag is running.
- `pointerdown` (primary button, `pointerType !== 'touch'`): `setPointerCapture`,
  start drag. `pointermove`: throttled with `requestAnimationFrame`; resolve
  the column under the pointer via `document.elementFromPoint` →
  `closest('[data-col-month],[data-col-year],[data-col-summary]')`, compute
  `resolveDropMonth`, update preview state. `pointerup`: commit via
  `planFill` → `onApplyChanges('Rellenar con tirador', changes)`.
  `pointercancel`, `lostpointercapture` without `pointerup`, and **Escape**
  (document `keydown` listener active only during the drag) cancel without
  changes (FR-023).
- Auto-scroll: while dragging within 40 px of the grid container's right/left
  edge, scroll the container horizontally per animation frame, so months
  beyond the viewport are reachable.
- Preview (FR-019): the target range is passed to the rows as
  `fillPreview: { rowIds:Set, slots, fromMonthKey, toMonthKey } | null`; cells
  inside get `data-fill-target="true"` (dashed outline). `ColumnarRow.areEqual`
  compares the preview only for that row. A floating tooltip
  (`data-testid="fill-tooltip"`, `role="status"`) near the pointer reads
  "Hasta: <formatMonthLabel(dropMonthKey)>", e.g. "Hasta: mar 2028".
- Result (FR-021): the existing paste-result bar is generalised to an action
  result: "N celdas rellenadas" plus " · M en años colapsados" when `M > 0`.
- The element resolver is injected (`resolveColumnAt(x, y)`), so RTL tests
  drive the drag with `fireEvent.pointerDown/Move/Up` and a stubbed resolver;
  jsdom has no `elementFromPoint` / layout.

**Alternatives rejected**: HTML5 drag-and-drop (ghost image, no Escape control,
poor in tables); mouse events (no pointer capture); a drag library (new
dependency, forbidden by FR-025).

## D10 — Keyboard alternative

**Decision**: Ctrl+Shift+→ (⌘+Shift+→ on macOS) in selection mode calls
`fillToEnd` with the current selection (cell, range, or month) — checked
**before** the Shift+Arrow range-extension branch (FR-024). It is a no-op in
edit mode (the input owns the keys). Documented in:

- a new "Atajos de teclado" popover in the toolbar
  (`components/columnar-plan/keyboard-shortcuts-help.tsx`, uses the existing
  `components/ui/popover`), which lists the whole grid keyboard table, and
- `docs/feat-columnar-debit-credit-fill.md`.

Month selection from the header: the month label becomes a button
"Seleccionar <mes>" (`data-month-select`); click or Enter selects the whole
month column (highlight + handle). Esc or focusing a cell clears it. The "⋯"
month menu stays as is.

## D11 — "Solo total" toggle in `view_state`

**Decision**: `ColumnarViewState.paymentView?: 'split' | 'total'`, added to
`viewStateSchema` (`z.enum(['split','total']).optional()`) and to
`sanitizeViewState` (unknown values dropped ⇒ default `'split'`). Saved with
the existing debounced `PATCH { viewState }` (no `revision`, no undo; last
write wins across tabs — FR-006). Toolbar control: `ToggleGroup`
(`components/ui/toggle-group`, already present) with items "Débito/Crédito"
and "Solo total", `data-testid="payment-view-toggle"`.

## D12 — Shared "actual spending" SQL

**Decision**: new server module `lib/columnar-plan/actual-amounts.ts`
(imports `sql` from `@/lib/db`) owning the single definition of the
classification and of "real spending":

```ts
fetchBudgetsByPaymentType(periodIds: string[]):
  { periodId; categoryId; paymentType; amount }[]
fetchActualSpendingByPaymentType(periodIds: string[]):
  { periodId; categoryId; paymentType; amount }[]
fetchIncomeTotals(periodIds) / fetchIncomesByDescription(periodId)
```

Both SQL queries bucket with
`CASE WHEN x.payment_method = 'credit' THEN 'credit' ELSE 'debit' END`
(empty/unknown → debit, spec Assumptions). Spending keeps today's filter
`(e.pending IS NULL OR e.pending = false) AND e.destination_fund_id IS NULL`.
`GET …/actuals` and `GET …/preload-source?type=period|period_actuals` both
call it; the old inline SQL in `actuals/route.ts` is deleted (FR-014: one
definition). Tested with `sql` mocked (`lib/columnar-plan/__tests__/actual-amounts.test.ts`),
asserting the SQL text contains the filter and the CASE and the mapping to the
typed result.

No conditional WHERE is needed (period ids are always given); if a future
optional filter appears it uses the sentinel pattern.

## D13 — Preload sources and mapping per subcolumn

**Decision**:

- `preloadSourceQuerySchema.type`: `z.enum(['simulation','period','period_actuals'])`.
- Response categories become `{ categoryId, categoryName, debit, credit }`
  (decimal strings). Mapping per source:
  - `simulation`: debit = `efectivo − ahorro_efectivo`, credit =
    `credito − ahorro_credito`, each clamped at 0 separately with warning
    `NEGATIVE_CLAMPED:<categoryId>:<paymentType>`.
  - `period` ("Presupuesto de un periodo"): budgets by payment type (D12).
  - `period_actuals` ("Gastos reales de un periodo"): spending by payment type
    (D12). Incomes: the same `incomes` query as `period` (FR-015).
- `lib/columnar-plan/preload-mapping.ts`: `PreloadSource.categories[].amount`
  becomes `{ debit, credit }` in cents; preview items carry `amounts: { debit,
  credit }` (incomes only `debit`). `buildPreloadChanges` writes per slot:
  - expense item: debit and credit slots; income item: debit only; Ahorros
    never touched.
  - `replace`: each slot = source, including 0; unmatched expense rows → 0 in
    both slots, unmatched income rows → 0 in debit.
  - `fillEmpty`: evaluated per slot (`before === 0`).
- `countCellsToZero(changes) = changes.filter(c => c.before > 0 && c.after === 0).length`
  replaces `countUnmatchedRows` in the dialog message, computed from the same
  `changes` that `onApply` sends (FR-016). The dialog recomputes changes on
  every preview/mode/range change (cheap: ≤ 120 months × rows × 2).
- Dialog: options "Presupuesto de un periodo" (`period`), "Gastos reales de
  un periodo" (`period_actuals`), "Simulación", plus the existing "Otro mes
  del mismo plan" (`month`, copies both slots). Preview table shows Débito and
  Crédito columns for expense items. Empty source ⇒ "No hay valores que
  aplicar".

## D14 — "Comparar con real" per subcolumn

**Decision**: `GET …/actuals` response per category becomes
`{ categoryId, budgetDebit, budgetCredit, spentDebit, spentCredit }`.
`buildComparison` yields `byCell: Map<cellKey(row, mk, slot), ActualCell>` for
`slot ∈ debit|credit|total` (total = sums; used in "Solo total") with
`diff = simulated(slot) − budget(slot)` (FR-010). Income stays one value per
month. The tooltip/accessible label of a split cell reads
"Débito X · Crédito Y · Total Z" and then the comparison text (FR-004).

## D15 — Excel export

**Decision**: `export-model.ts` columns become leaves with a slot:
`{ kind: 'month'|'year'|'total'|'average', monthKey?|year?, slot:
'debit'|'credit'|'total', label }`. In each month, year total, Total and
Promedio group there are three leaves: Débito, Crédito, Total (labels
`"ene 2027 Débito"`, `"ene 2027 Crédito"`, `"ene 2027 Total"`, `"Total 2027
Débito"`, …, `"Total Débito"`, `"Promedio Débito"`). `ExportRow.values` is
aligned with all leaves (the separate `total`/`average` fields go away).
Split rows (expense rows, subgroups, `Gastos`) fill the three; non-split rows
(incomes, savings, their section rows, footer rows, Saldo inicial) put the
value in the Total leaf and leave Débito/Crédito empty (FR-011). The export is
always "split", regardless of the screen toggle, so the file is complete.
`generateColumnarPlanExcel` in `lib/excel-export-utils.ts` loops over
`values` only (shared file; change required — listed in the summary).

## D16 — Performance with twice the cells

60 months × 80 rows now renders up to 9 600 editable `td`s. Measures:
`ColumnarRow.areEqual` compares only its own keys (both slots), the fill
preview and the selection per row; `computePlanTotals` stays one pass over
`monthKeys × rows × 2`. The existing perf test
(`columnar-grid-perf.test.tsx`, 60×80, < 200 ms) is updated to split mode and
must still pass (SC-006). If it fails, the fix is memoising per-cell props —
virtualization would need `@tanstack/react-virtual`, a new dependency that
requires user approval; it is **not** added silently.

## D17 — Error assertions vs. the existing error shape

The columnar API's error body is `{ error, code, field? }` (001 contract).
The rule "assert status, errorCode, message and errorDetails" maps to
`status`, `code`, `error` and `field` (asserted with `toEqual` on the whole
body, `field` absent when there is none). The contract is not renamed: other
columnar routes and the UI already depend on it.

## D18 — Testing infrastructure

- Unit (pure `lib/columnar-plan/*`) and RTL (`components/columnar-plan/*`):
  Jest, already in place.
- Route tests with `sql` mocked: new/changed routes under
  `app/api/columnar-plans/__tests__/` and
  `app/api/migrate-columnar-payment-split/__tests__/`. Following 004's
  precedent (Principle I), these folders are added to the first command of
  `test:integration` in **both** `package.json` and `scripts/check.mjs`
  (argument change, no new script).
- Persistence: `tests/integration/columnar-payment-split/` (`*.int.test.ts`,
  `TEST_DATABASE_URL`) proves on a real database that the migration keeps old
  values in Debit, is idempotent, that rollback folds credit, and that
  `PUT …/cells` upserts/deletes per payment type. Its root is added to
  `jest.integration.config.js`. Data is prepared through the routes (create
  plan → put cells), never with direct INSERTs, except the pre-migration
  state, which no endpoint can produce (comment names it).
- Browser (Playwright + axe, desktop and phone): `@playwright/test` and
  `@axe-core/playwright` are **not installed** and `tests/e2e/` does not
  exist (same blocked item as 003/004). Planned specs live in
  `tests/e2e/columnar-debit-credit-fill/`; they stay red/unbuilt until the
  user approves the dev dependencies (open item O1). Not replaced by anything
  else (Principle V).
