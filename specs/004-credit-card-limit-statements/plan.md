# Implementation Plan: Credit card limit, statements and audit in debt tracking

**Branch**: `franktique/feat/imporve-credit-card` | **Date**: 2026-12-17 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/004-credit-card-limit-statements/spec.md`

## Summary

In `/seguimiento-deudas` → "Tarjetas", every visible credit card gets a limit
(`cupo`), its current balance (latest statement's total balance at cutoff, or
the sum of its debts) and available limit. Each card gets an "Extractos (N)"
side panel to upload PDF statements, see what each one asks to pay, relate it
to the expenses it charges and to the budget/paid amounts of its payment
category in the due month, and audit wrong card / wrong payment method /
different amount / unregistered charges with one-click, confirmed, undoable
fixes.

Technical approach: **reuse** Conciliación's data and engine
(`card_statements`, `card_statement_decisions`, `lib/card-statements/`,
`components/card-statements/`) instead of building a parallel one. Changes to
that module: total balance in the three readers, a `wrong_payment_method`
verdict split out of `wrong_card` (Conciliación's display pinned unchanged), a
month/year-keyed reconciliation that works without a period, a
`card_statement_fixes` table so "resuelta" is a real state, and the action
logic extracted from `CardStatementsView` into a hook both views use. New: a
`credit_limit` column with its migration, `GET /api/debt-obligations/cards`
with pure limit math, and the panel UI. Details and rationale:
[research.md](./research.md).

## Technical Context

**Language/Version**: TypeScript 5 (strict), Node 20, `TZ=America/Bogota`

**Primary Dependencies**: Next.js 15 App Router, React 18, Radix via `components/ui/` (`sheet`, `tabs`, `select`, `alert-dialog`, `progress`), Tailwind, Zod, lucide-react, `unpdf` (already used by `lib/card-statements/pdf.ts`), `sql` from `lib/db.ts`. **No new runtime dependency.**

**Storage**: Neon PostgreSQL. New column `credit_cards.credit_limit` (migration `POST /api/migrate-credit-card-limit`); new table `card_statement_fixes` (created by the existing idempotent `POST /api/migrate-card-statements`). `card_statements.data` JSON gains `totalBalance` / `totalBalanceSource` (read-time fallback for old rows). See [data-model.md](./data-model.md).

**Testing**: Jest + RTL (unit, routes with `sql` mocked); Jest persistence suite on `TEST_DATABASE_URL`; Playwright + axe at desktop and 360 px — **dev dependencies pending user approval** (open item O1).

**Target Platform**: Web (desktop and phone browsers), Vercel serverless.

**Project Type**: Monolithic Next.js web app (UI + API routes).

**Performance Goals**: SC-003 — upload and show the detail in < 10 s (PDF ≤ 4 MB, parse in memory; today's Conciliación upload is well under that). Cards endpoint: one query per table (cards, debts aggregate, statements) — no N+1 per card.

**Constraints**: integer pesos, exact to the peso (SC-002); PDF never stored (FR-025); UI copy Spanish, identifiers English; usable at 360 px; session required; no change to debts from statements (FR-017a); fund balances only through existing expense routes.

**Scale/Scope**: single user; ~5–10 cards, ~12 statements per card per year, ~100 lines per statement.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| Principle | Status | How |
|---|---|---|
| I. One gate command | ✅ | `pnpm check` (`scripts/check.mjs`) exists from 003. This feature adds its route tests to the first command of `test:integration` in **both** `package.json` and `scripts/check.mjs` (which repeats the folder list), and its persistence folder to `jest.integration.config.js` roots. |
| II. Tests per layer, deterministic | ⚠️ Partial (blocked, not waived) | Unit + route + persistence tests per story are planned. Browser tests per story (projects `desktop` and `phone-360` + axe) are planned in `tests/e2e/credit-card-statements/`, but Playwright/axe are not approved yet (O1) and the shared config/fixtures come from 003 T006/T007 (also blocked). Dates are injected; no real clock or fixed waits. |
| III. Documented start | ✅ | README gains the two migration calls and the statement panel in the feature list; `docs/feat-card-statements.md` gets the debt-tracking entry point, the new verdict and the fixes table. |
| IV. Smoke evidence | ✅ (later) | Written by the smoke bot after implementation; quickstart lists the scenarios. |
| V. Tests never loosened | ✅ | Existing Conciliación tests (`matching`, `readers`, `server`, `view`, routes) stay; new verdict gets new assertions, no expectation is relaxed. Regression test pins Conciliación buckets for cash expenses. |
| VI. Brief over ease | ✅ | Every capability in the brief is built (limit, available limit, multiple statements per card and period, extraction, relation to prior expenses and current budget/payments, audit of card and payment type, corrections). No AI was requested; PDF reading stays deterministic. Cuts listed below with reasons. The brief names no quality attribute (robust/scalable/secure) needing a dedicated measurement test. |
| Additional constraints | ✅ | English identifiers; no new deps except the pending test-only ones (asked, not added); nothing dev-only ships (no PDFs or seeders committed). |

**Gate result**: PASS with one open item (O1) that is a user approval, not a
design violation. Re-checked after Phase 1: unchanged.

### Cuts (Principle VI)

| Cut | Reason |
|---|---|
| Balance adjusted for movements after the cutoff | Out of scope by clarification Q1. |
| Manual statement entry | Out of scope by clarification Q7. |
| New banks | Spec assumption: same banks as Conciliación. |
| Scanned / foreign-currency PDFs | Same limit as Conciliación. |

### Recorded deviation for review

The total-balance fallback uses `minimumPayment` (printed) `+ Σ deferred
balances` instead of the literal "pago total + saldos pendientes", to avoid
double counting where the printed "pago total" already includes deferred
balances (research R1). The printed minimum is used rather than
`Σ amountDue(lines)` because the `Pago mínimo` sum check only warns (it has a
tolerance and does not block), so the line sum can differ from the bank's
figure. spec.md (FR-008, edge case, clarification note) was aligned during
`/speckit-analyze`.

### Open items

- **O1** — Approve dev dependencies `@playwright/test` and `@axe-core/playwright`
  and provide `TEST_DATABASE_URL`. Without them the browser and persistence
  tasks stay red and are reported as open risk; they are not replaced.
- **O2** — Verify against one real PDF per bank (Davivienda, Falabella CMR)
  before closing US1/US2; the PDFs are not committed: (a) the printed
  total-balance label; (b) that the computed fallback (printed minimum +
  Σ deferred `balance`) is close to the printed "Pago total"; (c) that
  `StatementLine.balance` is the balance *after* this month's installment (if
  it includes it, the installment would be counted twice).

## Project Structure

### Documentation (this feature)

```text
specs/004-credit-card-limit-statements/
├── plan.md              # This file
├── research.md          # Phase 0
├── data-model.md        # Phase 1
├── quickstart.md        # Phase 1
├── contracts/
│   ├── api.md           # Phase 1
│   └── ui.md            # Phase 1
└── tasks.md             # Phase 2 (/speckit-tasks)
```

### Source Code (repository root)

```text
types/
├── credit-cards.ts                     # + credit_limit (type + Zod)
├── card-statements.ts                  # + totalBalance(Source), wrong_payment_method, FixType, AuditState
└── debt-tracking.ts                    # + CardSummary for the Tarjetas tab

lib/card-statements/
├── readers/{nu,falabella,davivienda}.ts  # + totalBalance
├── balance.ts                          # NEW totalBalanceOf (fallback, old rows)
├── matching.ts                         # wrong_payment_method split
├── fixes.ts                            # + fixPaymentMethod
├── server.ts                           # loadMonthReconciliation, fixes in response, export toStatement/loadCards
├── tables.ts                           # + card_statement_fixes
├── audit.ts                            # NEW auditStateOf, auditSummary
├── budget-comparison.ts                # NEW compareWithBudget
├── scope.ts                            # NEW scopeToStatement
└── __tests__/                          # readers, matching, balance, audit, budget-comparison, scope, server

lib/debt-tracking/
├── card-limit.ts                       # NEW cardLimitSummary, parseLimitInput, visibleCards
├── card-summaries.ts                   # NEW SQL loader for /api/debt-obligations/cards
└── __tests__/

app/api/
├── debt-obligations/cards/route.ts     # NEW (+ __tests__)
├── card-statements/route.ts            # + ?month&year
├── card-statements/upload/route.ts     # + expectedCardId / confirmCardId
├── card-statements/fixes/route.ts      # NEW POST/DELETE (+ __tests__)
├── credit-cards/route.ts, [id]/route.ts# + credit_limit
└── migrate-credit-card-limit/route.ts  # NEW (+ __tests__)

scripts/
├── create-credit-card-limit-migration.sql    # NEW
├── rollback-credit-card-limit-migration.sql  # NEW
├── create-card-statements-migration.sql      # + card_statement_fixes
└── rollback-card-statements-migration.sql    # + card_statement_fixes

components/card-statements/
├── use-finding-actions.tsx             # NEW, extracted from card-statements-view.tsx
├── payment-category-select.tsx         # NEW, extracted from statement-cards.tsx
├── use-card-statements.ts              # + month/year source, applyFix/undoFix
├── upload-statements.tsx               # + expectedCardId, mismatch confirm
├── buckets.ts, line-row.tsx            # map wrong_payment_method like wrong_card
├── card-statements-view.tsx            # uses the extracted hook (behavior unchanged)
└── __tests__/

components/debt-tracking/
├── debt-tracking-main.tsx              # merge cards list with debts
├── debt-card-group.tsx                 # limit block, inactive badge, Extractos (N)
├── card-limit-editor.tsx               # NEW inline editor
├── card-statements-panel.tsx           # NEW Sheet + statement select + 3 tabs
├── payment-detail.tsx                  # NEW tab 1
├── budget-comparison.tsx               # NEW part of tab 2
├── audit-summary.tsx                   # NEW part of tab 3
└── __tests__/

components/credit-cards-view.tsx        # + optional "Cupo total" field

tests/integration/credit-card-statements/*.int.test.ts   # persistence (TEST_DATABASE_URL); each imports ./setup-db
tests/e2e/credit-card-statements/*.spec.ts               # browser, projects desktop + phone-360, axe (O1)

docs/feat-card-statements.md, README.md                  # documentation
```

**Structure Decision**: the existing monolith layout. Statement logic stays in
`lib/card-statements/` and `components/card-statements/` (shared with
Conciliación); debt-tracking-specific logic goes in `lib/debt-tracking/` and
`components/debt-tracking/`.

### Shared files touched, with reason (CLAUDE.md)

| File | Reason |
|---|---|
| `types/credit-cards.ts`, `app/api/credit-cards/*` | The limit is a card attribute edited from two views (FR-001). |
| `jest.integration.config.js` | Only integration runner; gains the new suite in `roots` only. `globalSetup`/`setupFiles` keep pointing at the feature-agnostic business-projections files; the 004 DB setup is imported by each 004 test file, not added globally (a global entry would break 003's suite before the 004 migration routes exist). |
| `scripts/check.mjs` **and** `package.json` `test:integration` | Both hard-code the route-test folders of the integration part; both get the feature's folders (Principle I). No new script names. |
| `tests/e2e/playwright.config.ts` (created by 003 T006) | New project `phone-360` (360×800, FR-007b) limited to `credit-card-statements/**`, and `testIgnore` for that folder on 003's `phone` (390×844) project. 003's projects are otherwise unchanged. |
| `lib/__tests__/session.test.ts` | The existing "API gate" middleware test gains the feature's routes (FR-024); no assertion is removed. |
| `components/credit-cards-view.tsx` | Limit field in the card form (FR-001). |

`lib/db.ts`, `components/ui/*`, `context/budget-context.tsx` and the layout are
**not** changed. `useBudget()` is only read (`periods`, `categories`,
`refreshData`).

## Delivery order (for /speckit-tasks)

1. Foundation: migration + types + `totalBalance` in readers + `wrong_payment_method` + fixes table + month reconciliation (+ tests, Conciliación regression).
2. US1 (P1): cards endpoint, limit math, inline editor, form field, tab merge.
3. US2 (P1): panel, upload with mismatch, statement list, Detalle de pago, delete.
4. US3 (P2): Gastos y presupuesto (matches, leftovers, budget comparison, category select).
5. US4 (P2): Auditoría (summary, actions via extracted hook, fixes record, undo).
6. Docs, persistence and browser suites, gate.

## Complexity Tracking

No constitution violation to justify. The one structural addition beyond the
minimum — the `card_statement_fixes` table — is required by FR-021/FR-022 and
the "Decisión de auditoría" entity (research R6).
