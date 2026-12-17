# Research: Credit card limit, statements and audit in debt tracking

**Feature**: `specs/004-credit-card-limit-statements/` | **Date**: 2026-12-17

Every open technical point from the spec and from the clarification rounds is
resolved below. Each entry: **Decision**, **Rationale**, **Alternatives
considered**. Code references are to commit `603bfd4`.

---

## R1. Total balance (`saldo total`) in the three PDF readers

**Context**: `ParsedStatement` (`types/card-statements.ts`) has
`minimumPayment` and `totalPayment` but no total balance. FR-004/FR-008 need
it. No reader extracts it today.

**Decision**:

- Add two fields to `ParsedStatement`:
  `totalBalance: number` and `totalBalanceSource: 'printed' | 'computed'`.
- Each reader first looks for a printed total balance label in its cover box:
  - **Davivienda** (`readers/davivienda.ts`): left box, same `box()` helper,
    labels tried in order `Saldo total`, `Deuda total`, `Saldo a la fecha`.
  - **Falabella CMR** (`readers/falabella.ts`): `minimumBox()` map, keys
    `saldo total`, `deuda total`, `saldo a la fecha`; plus a cover-text regex
    `saldo total(?: a la fecha)?:?\s*\$\s*([\d.]+,\d{2})`.
  - **Nu** (`readers/nu.ts`): Nu does not print a single total; it prints
    `PAGO MÍNIMO` (what is due this month) and `Deuda restante` (the pending
    balances of deferred purchases). `totalBalance = minimumPayment + remaining`
    with `totalBalanceSource = 'computed'`. This is exactly the spec formula
    "pago del mes + saldos pendientes de las cuotas diferidas" using the two
    printed figures, and equals today's `totalPayment` for Nu.
- When the printed label is missing (Davivienda / Falabella), fallback:
  `totalBalance = minimumPayment (printed) + Σ balance(lines with installments > 1)`,
  `totalBalanceSource = 'computed'`. The printed minimum is used instead of
  `Σ amountDue(lines)`: the `Pago mínimo` sum check only warns (tolerance,
  `readers/common.ts`), so the line sum may differ from the bank's figure, and
  Nu's check sums only unpaid lines. *(Adjusted in `/speckit-analyze`.)*
- When a printed total exists, a new `sumCheck('Saldo total', computedFallback,
  printed)` is added so a misread label shows up in the existing "no cuadra"
  warning (FR-011).
- Old rows in `card_statements.data` lack the fields. `toStatement()` in
  `lib/card-statements/server.ts` fills them on read with the same fallback
  for every bank (old Nu rows included: `Deuda restante` is not stored, but
  `minimumPayment` and the line balances are)
  (pure function `totalBalanceOf(parsed)` in `lib/card-statements/balance.ts`),
  so no data migration is needed and re-uploading the PDF upgrades the row to
  the printed value.

**Deviation recorded for review (Edith / Vision)**: the clarification says the
fallback is "pago total + saldos pendientes". For these banks the printed
"Pago total" already includes the deferred balance (it is the pay-off amount),
so adding the pending balances again would double count. The plan uses the
month's charge as printed (`minimumPayment`) instead of `totalPayment`.
spec.md FR-008, its edge case and a note on the clarification were aligned
to this formula during `/speckit-analyze`. Meaning
is preserved ("lo del mes + lo diferido"); only the operand changes.

**Open risk**: the exact label wording for Davivienda and Falabella is not
verifiable from the repo (no real PDFs are committed, by design). Tests use
synthetic pages in the same `"y | x:text"` format as
`lib/card-statements/__tests__/readers.test.ts`. The implementer must check the
label once against a real PDF of each bank supplied by the user and not
commit it, and check there that the fallback is close to the printed "Pago
total" and that `StatementLine.balance` is the balance after this month's
installment (O2 / T069).

**Alternatives considered**:

- Always compute, never read a printed figure: rejected, the clarification
  asks for the bank's printed figure first.
- Use `totalPayment` as the balance: wrong for Nu-style statements and
  unverifiable for the others.
- Backfill old rows with a data migration: unnecessary, read-time fallback is
  deterministic and the PDF is not stored (FR-025) so a backfill could not read
  a label anyway.

---

## R2. Separate "wrong payment method" from "wrong card" in matching

**Context**: `lib/card-statements/matching.ts:222`
`pair(byName(3, notCredit), 'wrong_card')` labels cash/debit expenses as
`wrong_card`. FR-018 needs a distinct verdict; Conciliación must look the same.

**Decision**:

- Add `'wrong_payment_method'` to the `Verdict` union and to `Backing.verdict`.
- In `reconcile()`:
  - `pair(byName(3, notCredit), 'wrong_payment_method')`.
  - The confirmed-pair pass `pair(confirmed((c, g) => !onItsCard(c, g)), ...)`
    is split in two: credit not on this card → `wrong_card`; not credit →
    `wrong_payment_method`.
- Add it to `UNRESOLVED` so `isPending()` treats it as pending.
- `fixes.ts`: new `fixPaymentMethod(l, e)` returns
  `{ payment_method: 'credit', credit_card_id: e.creditCardId }`; `fixCard`
  keeps accepting only `wrong_card`.
- **Conciliación unchanged**: `components/card-statements/buckets.ts` maps
  `wrong_payment_method` to the same `card` bucket and the same `wrongCard`
  group; `line-row.tsx` renders it with the same text branch as `wrong_card`
  (it already says "La registraste en efectivo…" via `placeOf`); the
  Conciliación "move" action dispatches to `fixPaymentMethod` for this verdict,
  producing the identical expense change it produces today. A regression unit
  test runs `groupLines` + `amountsByBucket` on a fixture with a cash expense
  and asserts the same buckets/amounts as before the change.

**Rationale**: one source of truth for the verdict (FR-018 "único veredicto"),
counted per type by the audit summary (FR-022), without changing what
Conciliación shows.

**Alternatives considered**: derive the verdict in the debt-tracking UI from
`wrong_card` + `expenses[0].method`. Rejected: two places would define the
same classification and the audit counts would live outside the matcher.

---

## R3. Which reconciliation a single card statement uses

**Context**: `loadReconciliation(period)` reconciles *all* statements of one
payment month together (one expense backs one charge across all cards). It
returns empty if the period does not exist.

**Decision**:

- Refactor `loadReconciliation` into
  `loadMonthReconciliation({ month, year }, period: PeriodRow | null)`.
  Statements, expenses, decisions, matching and suggestions do not need a
  period; only `budgets` does (empty object and `period: null` when missing →
  UI shows "sin periodo", spec edge case).
  `loadReconciliation(period)` stays as a thin wrapper so `/conciliacion`
  behavior is identical.
- `GET /api/card-statements` accepts `?month=&year=` in addition to
  `?period_id=`; with month/year it resolves the period by month/year
  (nullable) and calls `loadMonthReconciliation`.
- The debt-tracking panel loads the month of the selected statement and scopes
  the view to that statement client-side (`scopeToStatement(data, id)`, pure,
  in `lib/card-statements/scope.ts`). Findings already filter by statement id
  (`Findings` prop `card`).

**Rationale**: the panel shows exactly the verdicts Conciliación shows for the
same statement (FR-015, FR-023). Reconciling one statement alone could give a
different pairing when two cards compete for the same expense.

**Alternatives considered**: a per-statement endpoint that reconciles only that
statement. Rejected for the consistency reason above.

---

## R4. Cards shown in the "Tarjetas" tab and their limit summary

**Context**: `components/debt-tracking/debt-tracking-main.tsx` builds
`cardGroups` from debts only. FR-006 needs all active cards plus inactive ones
with debts or statements.

**Decision**:

- New endpoint `GET /api/debt-obligations/cards` (server module
  `lib/debt-tracking/card-summaries.ts`) returns, per visible card: card row
  incl. `credit_limit`, `debts_balance` (Σ `saldo_actual` of active debts),
  `statements` (summaries, newest cutoff first) and the computed limit block.
- Statement ↔ card association reuses `toStatement()` / `cardsOf()` from
  `lib/card-statements/` (exported): a statement belongs to card X when
  `X ∈ cardIds`. A statement with a physical and a virtual number appears under
  both cards that are the same card, as Conciliación already treats them.
- Visibility: `is_active OR debts_count > 0 OR statements.length > 0`
  (pure function `visibleCards`).
- `debt-tracking-main.tsx` merges this list with `debts` by card id:
  each `DebtCardGroup` receives the card summary (possibly with zero debts).
  The empty message shows only when the merged list is empty.
- Limit math is a pure function `cardLimitSummary(card, debtsBalance,
  latestStatement)` in `lib/debt-tracking/card-limit.ts`:
  - `balance` = latest statement `totalBalance` (source `statement`, with
    `cutoff`) else `debtsBalance` (source `debts`).
  - `limit` null when `credit_limit` is null or 0 → `available` and
    `usedPercent` null (no divide by zero).
  - `available = limit − balance` (may be negative), `usedPercent =
    round(balance / limit × 100)`, `overLimit = balance > limit`.
  - `debtsDifference = debtsBalance − latestStatement.totalBalance` (info only,
    FR-017a), null without a statement.
  - All integer pesos; statement balances are rounded with `Math.round` before
    subtracting so SC-002 holds to the peso.

**Alternatives considered**: extend `GET /api/credit-cards` with summaries.
Rejected: that route is shared by every card selector in the app; the summary
needs debts and statements, which belong to this feature.

---

## R5. Storing the limit (`credit_limit`)

**Decision**:

- Column `credit_cards.credit_limit BIGINT NULL` with
  `CONSTRAINT check_valid_credit_limit CHECK (credit_limit IS NULL OR credit_limit >= 0)`.
- Migration: `scripts/create-credit-card-limit-migration.sql`,
  `scripts/rollback-credit-card-limit-migration.sql`,
  `app/api/migrate-credit-card-limit/route.ts` with `GET` (status), `POST`
  (apply, idempotent), `DELETE` (rollback), same shape as
  `app/api/migrate-credit-card-cutoff-day/route.ts`.
- Zod: `credit_limit` in `CreateCreditCardSchema` / `UpdateCreditCardSchema`:
  `z.number().int('El cupo debe ser un número entero').min(0, 'El cupo no puede ser negativo').max(Number.MAX_SAFE_INTEGER).nullable().optional()`.
  `0` is normalized to `null` before saving (FR-002 "vacío o 0 = sin cupo").
  The UI parses the input text with a pure `parseLimitInput(text)` that rejects
  decimals, letters and negatives with the same Spanish messages.
- Both editors write through the existing `PUT /api/credit-cards/[id]`
  (dynamic SET clause gains `credit_limit`), so both edit the same datum
  (FR-001). `GET /api/credit-cards` and `GET /api/credit-cards/[id]` select the
  new column.
- If the column is missing (`42703`), `GET /api/debt-obligations/cards`
  answers `409 { code: 'missing_migration' }` and the tab shows a
  "Preparar cupo y extractos" button that POSTs the two migrations
  (same pattern as Conciliación's `setUp`).

---

## R6. Recording applied fixes ("resuelta") and the audit states

**Context**: FR-021 states pending / resolved / ignored / to-claim; FR-022
counts resolved. Today decisions only store `correct | disputed | is_match |
not_match`. After a fix the line becomes `matches` and is indistinguishable
from a line that always matched. The key entity "Decisión de auditoría"
includes "la corrección aplicada, si la hubo".

**Decision**:

- New table `card_statement_fixes` (see data-model) created inside
  `createCardStatementTables()` (idempotent `CREATE TABLE IF NOT EXISTS`, so
  `POST /api/migrate-card-statements` creates it on existing installs), and
  added to `scripts/create-card-statements-migration.sql` /
  rollback.
- State mapping (pure `auditStateOf(line, fixes)` in
  `lib/card-statements/audit.ts`):
  - `ignored` ← decision `correct` on a non-`matches` verdict.
  - `to_claim` ← decision `disputed`.
  - `resolved` ← a fix row exists for the line and the line is no longer
    pending.
  - `pending` ← `isPending(line)`.
  - otherwise `ok` (matches / bank fee / payment / refund / old).
- New route `POST /api/card-statements/fixes` records a fix and
  `DELETE /api/card-statements/fixes` (by statement + key) removes it on undo.
  The expense itself is still changed through the existing
  `PUT /api/expenses/[id]` / `POST /api/expenses` (which keep fund balances
  consistent, R11).
- The shared hook `useCardStatements` gets `applyFix(...)`, used by **both**
  views so a fix done in Conciliación also counts as resolved in the debt view
  (FR-023). Conciliación's visible output does not change (it does not render
  the state).
- Fixes cascade-delete with the statement (FR-014) and survive re-upload
  because re-upload is an `ON CONFLICT DO UPDATE` keeping the same `id`
  (FR-021).

**Alternatives considered**: a new decision value `fixed` in
`card_statement_decisions`. Rejected: `reconcile()` treats any non-pair
decision as "decided", which would push fixed lines into the "Aceptados"
bucket in Conciliación (a visible change) and it cannot store which correction
was applied.

---

## R7. Uploading from a card that is not the statement's card (FR-012)

**Decision**:

- `POST /api/card-statements/upload` accepts two optional form fields:
  `expectedCardId` (the card the panel belongs to) and `confirmCardId`.
- With `expectedCardId`, after parsing and before saving: if
  `cardsOf(parsed, cards)` does not contain it, respond
  `409 { code: 'card_mismatch', lastFour, bank, expectedLastFour }` and save
  nothing.
- The client asks "Este extracto es de la tarjeta ···1234, no de ···5678.
  ¿Asociarlo igual a esta tarjeta?". On confirm it re-posts the same in-memory
  `File` (and password) with `confirmCardId`; `saveStatement` then sets
  `credit_card_id = confirmCardId` (the owner's choice already wins in
  `toStatement()`).
- Without `expectedCardId` (Conciliación) behavior is unchanged.
- Replacement (US2-3) already exists: response `200` + `replaced: true`; the
  panel shows "Reemplazó el extracto del corte … y conservó tus decisiones".

---

## R8. Reusing `components/card-statements/` in the panel

**Decision**:

- Extract the action logic now inside `CardStatementsView` (`attempt`, `undo`,
  `change`, the `FindingActions` object, register / delete dialogs) into
  `components/card-statements/use-finding-actions.tsx`. `CardStatementsView`
  and the new panel both call it. This is a refactor inside the feature's own
  shared module; Conciliación's behavior is pinned by a render test before the
  move.
- Panel (`components/debt-tracking/card-statements-panel.tsx`) renders:
  - "Detalle de pago" tab: new `PaymentDetail` (totals, due label via
    `due-label.ts`, breakdown by line type) + existing `UpcomingInstallments`.
  - "Gastos y presupuesto" tab: existing `Findings` scoped with `card=statementId`
    in read mode for the matched/unmatched lists, plus new `BudgetComparison`
    and the existing leftovers group ("registrados pero no en el extracto").
  - "Auditoría" tab: new `AuditSummary` (counts per verdict and state) +
    existing `Findings` with actions, + `RegisterExpenses` dialog.
  - Upload: existing `useUploads` / `DropZone` / `UploadList`, with the
    `expectedCardId` extension.
- Payment category picker: existing control in `statement-cards.tsx` is
  extracted into `components/card-statements/payment-category-select.tsx` and
  used by both.

**Alternatives considered**: copy the components into `components/debt-tracking/`.
Rejected by the brief and by maintenance cost.

---

## R9. Panel layout and phones (FR-007a, FR-007b)

**Decision**: `components/ui/sheet.tsx`, `side="right"`, classes
`w-full sm:max-w-3xl` (full screen under 640 px). Statement list as a
`Select` at the top (newest first), the newest preselected. Tabs with
`components/ui/tabs`. `Findings` already uses container queries
(`@container(min-width:42rem)`) and stacks rows below that width, so at
360 px the movement tables render as stacked cards without new CSS; the panel
body gets `@container`. All action buttons are ≥ 44 px tall (existing
`RowActions`). Max 2 clicks to any statement: "Extractos (N)" → pick in the
select (SC-005).

---

## R10. Payment vs budget comparison (FR-017)

**Decision**: pure `compareWithBudget(statements, budgets, categoryId)` in
`lib/card-statements/budget-comparison.ts`. Group = all statements of the same
payment month with the same `paymentCategoryId` (from the unscoped month data,
R3). Output: `{ totalPayment, minimumPayment, expected, paid,
diffTotalVsExpected, diffMinimumVsExpected, remainingToPayTotal,
remainingToPayMinimum, statementsInGroup }`; `null` budget fields with
`period: null` → "sin periodo"; no category → "elige la categoría de pago".
The category is editable with the shared picker (PATCH
`/api/card-statements/[id]` already exists).

---

## R11. Fund balance consistency of fixes (FR-020)

**Decision**: every fix goes through the existing expense routes:

- Move / change to credit / correct amount → `PUT /api/expenses/[id]`, which
  reverts the old source/destination fund effect and reapplies the new one in
  the same request. The fix keeps the expense's source fund as registered, as
  Conciliación does today, so fund balances stay equal to what the stored
  expense says.
- Register → `POST /api/expenses` without `source_fund_id`: no fund moves
  (FR-019a).
- Undo uses the same routes with the "before" values.

A route test per fix type asserts the exact `UPDATE funds` statements issued
(mocked `sql`). No new fund-mutating SQL is added (CLAUDE.md: nothing
recomputes balances afterwards).

---

## R12. Registered expenses not in the statement (FR-016)

**Decision**: reuse Conciliación's leftovers exactly: list "Los registraste y
el banco no los cobra", actions "Dejar así" (decision `correct` → state
`ignored`) and, for `duplicate`, "Borrar el repetido" (delete with undo). They
count in the audit summary as their own type `not_charged` / `duplicate`.
No new action is introduced (low impact, as Vision noted).

---

## R13. Test layers and the gate (Constitution I, II)

**Decision**:

- Unit (Jest, existing `pnpm test`): readers total balance (3 banks, printed
  and fallback), matching split + Conciliación regression, `cardLimitSummary`,
  `visibleCards`, `parseLimitInput`, `auditStateOf`, `compareWithBudget`,
  `scopeToStatement`, `totalBalanceOf`; component tests (RTL) for the header
  limit editor, the panel tabs and the audit summary.
- Route tests with `sql` mocked: `GET /api/debt-obligations/cards`,
  `PUT /api/credit-cards/[id]` (`credit_limit`), `POST /api/credit-cards`,
  `POST|DELETE /api/card-statements/fixes`, upload `card_mismatch`,
  `GET /api/card-statements?month&year`, `migrate-credit-card-limit`.
  These go in `test:integration`'s first command list, as 003 did.
- Persistence suite: `tests/integration/credit-card-statements/*.int.test.ts`
  against `TEST_DATABASE_URL`, reusing `tests/shared/test-db-guard.ts`;
  `jest.integration.config.js` `roots` gains the new folder (shared file,
  justified: it is the only integration runner).
- Browser: `tests/e2e/credit-card-statements/*.spec.ts` on projects `desktop`
  (1280×800) and `phone-360` (360×800, added to 003's shared
  `tests/e2e/playwright.config.ts`, limited to this folder), axe. Reuses 003's
  `tests/e2e/fixtures.ts` (login, prefix, `expectNoA11yViolations`).
- Persistence setup: no new `globalSetup`; each 004 `*.int.test.ts` imports
  `./setup-db` (migrations in `beforeAll`). The config only gains the root.
- Session (FR-024): the 401 comes from `middleware.ts`, so it is asserted in
  the existing "API gate" test (`lib/__tests__/session.test.ts`), not in the
  handler route tests.
  **Blocked**: `@playwright/test` and `@axe-core/playwright` are still not
  approved (same as 003, REPORT.md) and `TEST_DATABASE_URL` is not provided.
  The tasks are generated anyway and left failing/red if not unblocked; they
  are not replaced by a weaker check (Constitution V, VI).
- No real time: date-dependent functions take the date as an argument.

---

## R14. Things the brief asks for that are not built (cuts)

| Cut | Reason |
|---|---|
| Adjusting the current balance with purchases/payments after the cutoff | Out of scope by clarification (Q1). |
| Manual entry of statements | Out of scope by clarification (Q7). |
| New banks beyond Nu, Falabella CMR, Davivienda | Spec assumption: no new banks in this scope. |
| Scanned / foreign-currency statements | Out of scope, same as Conciliación. |
| Changing debts from a statement | Explicitly forbidden (FR-017a). |

No capability named in the brief is replaced by a simpler one. The brief does
not ask for AI; PDF reading stays deterministic (spec assumption).
