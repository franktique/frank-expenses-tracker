# Data model: Credit card limit, statements and audit

All amounts are integer Colombian pesos unless noted. Dates `YYYY-MM-DD`
(America/Bogota). Months are 0-indexed, as everywhere in the app.

## 1. `credit_cards` (existing, one new column)

| Column | Type | Rule |
|---|---|---|
| `credit_limit` | `BIGINT NULL` | `CHECK (credit_limit IS NULL OR credit_limit >= 0)`. `NULL` = "sin cupo". The API stores `0` as `NULL`. |

TypeScript (`types/credit-cards.ts`): `CreditCard.credit_limit: number | null`;
`credit_limit` optional+nullable in `CreateCreditCardSchema` and
`UpdateCreditCardSchema` (integer, ≥ 0). Neon returns `BIGINT` as string: the
route converts with `Number()` (safe below 2^53).

Migration: `POST /api/migrate-credit-card-limit` /
`scripts/create-credit-card-limit-migration.sql` /
`scripts/rollback-credit-card-limit-migration.sql`.

## 2. `card_statements` (existing, unchanged schema)

Unique `(bank, last_four_digits, cutoff_date)`; `payment_month/payment_year` =
month of the due date (or month after cutoff if `INMEDIATO`);
`credit_card_id`, `payment_category_id`, `data JSONB` (a `ParsedStatement`).

`ParsedStatement` (JSON, `types/card-statements.ts`) gains:

| Field | Type | Rule |
|---|---|---|
| `totalBalance` | `number` | Printed total balance, or fallback `minimumPayment` (printed) `+ Σ balance(lines with installments > 1)`; Nu: `minimumPayment + Deuda restante`. Never `totalPayment + deferred` (double count, research R1). |
| `totalBalanceSource` | `'printed' \| 'computed'` | Shown in the UI. |

Rows saved before this feature lack both; `toStatement()` fills them with
`totalBalanceOf(data)` on read (computed, same fallback for every bank: `minimumPayment` is stored in every row, `Deuda restante` is not).

## 3. `card_statement_decisions` (existing, unchanged)

`(statement_id, line_key)` PK; `decision ∈ correct | disputed | is_match | not_match`;
`ON DELETE CASCADE` from the statement.

## 4. `card_statement_fixes` (new)

Records a correction applied from either view.

| Column | Type | Rule |
|---|---|---|
| `statement_id` | `UUID NOT NULL` | FK `card_statements(id) ON DELETE CASCADE` |
| `line_key` | `TEXT NOT NULL` | Line key, or `expense\|<id>` for leftovers |
| `fix_type` | `VARCHAR(30) NOT NULL` | `CHECK IN ('move_card','to_credit','amount','register','delete_duplicate')` |
| `expense_id` | `UUID NULL` | Expense changed/created (no FK: a deleted expense must not erase history) |
| `before` | `JSONB NULL` | Expense fields before the change (for undo and display) |
| `created_at` | `TIMESTAMPTZ NOT NULL DEFAULT NOW()` | |

PK `(statement_id, line_key)`: one active fix per line; re-applying replaces it.
Created by `createCardStatementTables()` (idempotent) →
`POST /api/migrate-card-statements`; dropped by `dropCardStatementTables()`
before `card_statement_decisions`.

## 5. Derived (not stored)

### Verdict (`types/card-statements.ts`)

`matches | wrong_card | wrong_payment_method | different_amount | unregistered | suspicious | bank_fee | no_history | payment | refund`

Spec FR-018 label mapping: cuadra=`matches`, tarjeta incorrecta=`wrong_card`,
tipo de pago incorrecto=`wrong_payment_method`, valor distinto=`different_amount`,
sin registrar=`unregistered` (and `no_history`, shown as "anterior a tu historia"),
sospechoso=`suspicious`, cargo del banco=`bank_fee`, abono=`payment`,
devolución=`refund`.

### Audit state (`lib/card-statements/audit.ts`)

```
pending   ← isPending(line)
to_claim  ← decision = disputed
ignored   ← decision = correct AND verdict ≠ matches
resolved  ← fix row exists AND NOT isPending(line)
ok        ← anything else
```

Transitions: `pending → resolved` (apply fix, confirmed), `pending → ignored`,
`pending → to_claim`; undo returns to `pending` (fix row deleted / decision
removed). States persist across sessions and re-uploads (same statement id).

### Audit summary

`{ matches, byVerdict: Record<Verdict, number>, leftovers: { not_charged, duplicate }, states: Record<AuditState, number> }` per statement.

### Card summary (`lib/debt-tracking/card-limit.ts`)

```ts
interface CardLimitSummary {
  limit: number | null;            // null when credit_limit null/0
  balance: number;                 // integer pesos
  balanceSource: 'statement' | 'debts';
  balanceCutoff: string | null;    // statement cutoff when source = statement
  available: number | null;        // limit − balance, may be negative
  usedPercent: number | null;      // round(balance / limit × 100)
  overLimit: boolean;
  debtsBalance: number;            // Σ saldo_actual of active debts of the card
  debtsDifference: number | null;  // debtsBalance − latest totalBalance
}
```

### Statement summary (list in the panel / tab header)

`{ id, bank, lastFour, cutoff, start, dueDate, paymentMonth, paymentYear, totalPayment, minimumPayment, totalBalance, totalBalanceSource, paymentCategoryId, sumChecksOk }`, newest cutoff first.

### Budget comparison (`lib/card-statements/budget-comparison.ts`)

Group = statements of the same payment month and same `paymentCategoryId`.
`{ categoryId, statementIds, totalPayment, minimumPayment, period: {id,name}|null, expected|null, paid|null, diffTotal|null, diffMinimum|null }`
where `diffTotal = expected − totalPayment`, `diffMinimum = expected − minimumPayment`,
and "por pagar" = `max(0, totalPayment − paid)` / `max(0, minimumPayment − paid)`.

## 6. Relationships

```
credit_cards 1 ── * debt_obligations         (read only here)
credit_cards 1 ── * card_statements          (credit_card_id, or by last four via cardsOf)
card_statements 1 ── * card_statement_decisions
card_statements 1 ── * card_statement_fixes
card_statements * ── 1 categories            (payment_category_id)
categories 1 ── * budgets / expenses (per period)  → budget comparison
expenses * ── 0..1 credit_cards              (matched by reconcile())
```

## 7. Validation summary

| Input | Rule | Message (es) |
|---|---|---|
| Limit | digits, optionally with `.` thousand separators (`10.000.000`); no decimals (`1,5`, `1.5` rejected), ≥ 0; empty/0 → null | "El cupo debe ser un número entero", "El cupo no puede ser negativo" |
| Upload | PDF ≤ 4 MB, text PDF, supported bank | existing messages; unsupported lists banks |
| Upload from card | statement's card ≠ panel card → 409 `card_mismatch` until confirmed | "Este extracto es de la tarjeta ···X…" |
| Fix | only for the verdict it fixes, never on a decided line (`fixes.ts`) | existing messages |
| Register | category required; period required (preset from purchase month) | existing `RegisterExpenses` |
