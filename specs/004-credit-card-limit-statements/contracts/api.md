# API contracts

All routes require a session (`middleware.ts`); without it → `401
{ error: "Tu sesión terminó. Ingresa de nuevo." }` with header
`X-Session-Required: 1`, asserted in the middleware test
(`lib/__tests__/session.test.ts`), not in handler tests. JSON keys are
English; `error` messages are Spanish. Error bodies of the new/changed routes
always carry `{ code, error }` (and `details` for validation); tests assert
the whole body with `toEqual`. Existing reused routes keep their current
bodies (see "Unchanged, reused").

## New

### `GET /api/debt-obligations/cards`

Cards for the "Tarjetas" tab (FR-003, FR-004, FR-006, FR-017a).

`200`
```json
{
  "cards": [
    {
      "card": { "id": "uuid", "bank_name": "Nu", "franchise": "mastercard", "last_four_digits": "1111", "is_active": true, "cutoff_day": 18, "credit_limit": 10000000 },
      "debts_count": 2,
      "limit": { "limit": 10000000, "balance": 3200000, "balanceSource": "statement", "balanceCutoff": "2026-11-18", "available": 6800000, "usedPercent": 32, "overLimit": false, "debtsBalance": 3150000, "debtsDifference": -50000 },
      "statements": [ { "id": "uuid", "bank": "nu", "lastFour": "1111", "cutoff": "2026-11-18", "start": "2026-10-20", "dueDate": "2026-12-09", "paymentMonth": 11, "paymentYear": 2026, "totalPayment": 3200000, "minimumPayment": 410000, "totalBalance": 3200000, "totalBalanceSource": "computed", "paymentCategoryId": "uuid", "sumChecksOk": true } ]
    }
  ]
}
```
Visible: active, or with debts, or with statements. Sorted: active first, then
`bank_name`, `last_four_digits`.

Errors: `409 { code: "missing_migration", error: "Falta preparar el cupo y los extractos." }`
when `credit_limit` (42703) or the statement tables (42P01) are missing;
`500 { code: "load_failed", error: "No se pudieron cargar las tarjetas." }`.

### `POST /api/card-statements/fixes`

Records a fix after the expense change succeeded (FR-020, FR-021).

Body
```json
{ "statementId": "uuid", "key": "line key", "fixType": "move_card|to_credit|amount|register|delete_duplicate", "expenseId": "uuid|null", "before": { } }
```
`200 { "ok": true }` · `400 { code: "invalid", error: "Datos inválidos", details }` ·
`404 { code: "statement_not_found", error: "Extracto no encontrado" }` ·
`500 { code: "not_saved", error: "No se pudo guardar" }`.

### `DELETE /api/card-statements/fixes`

Body `{ "statementId": "uuid", "key": "..." }` → `200 { "ok": true }` (idempotent) ·
`400 { code: "invalid", error: "Datos inválidos", details }`.

### `GET|POST|DELETE /api/migrate-credit-card-limit`

Same shape as `migrate-credit-card-cutoff-day`: `GET` →
`{ success, status: { credit_limit_column_exists, constraint_exists, migration_completed } }`;
`POST` applies idempotently; `DELETE` rolls back.

## Changed

### `GET /api/card-statements?month=M&year=Y`

New alternative to `?period_id=`. Reconciles payment month `M/Y` even if the
app has no period for it (`period: null`, `budgets: {}`). Response type
`ReconciliationResponse` (unchanged shape), plus:

- `statements[*].totalBalance`, `statements[*].totalBalanceSource`
- `fixes: Record<string, FixType>` keyed by `${statementId}#${key}`
- lines may carry verdict `wrong_payment_method`

`400 { code: "invalid", error: "Mes o año inválido" }` for month ∉ 0..11 or non-integer year. Without
`month/year` the route behaves exactly as today.

### `POST /api/card-statements/upload`

New optional multipart fields:

- `expectedCardId` (uuid): if the parsed statement is not of that card →
  `409 { code: "card_mismatch", error, bank, lastFour, expectedLastFour }`, nothing saved.
- `confirmCardId` (uuid): saves and associates the statement to that card.

Unsupported bank keeps `422 { code: "unrecognized", error: "No reconozco este extracto. Por ahora leo tarjetas de Nu, Banco Falabella y Davivienda." }`.
Success response adds `totalBalance`, `totalBalanceSource`, `cutoff`, `replaced`.

### `POST /api/credit-cards`, `PUT /api/credit-cards/[id]`

Accept `credit_limit: integer ≥ 0 | null` (0 → stored as null).
`400 { error: "Validation failed", details }` with Spanish messages from R5.
`GET /api/credit-cards` and `GET /api/credit-cards/[id]` return `credit_limit`
(number or null).

### Unchanged, reused

`PATCH|DELETE /api/card-statements/[id]` (current error bodies have no `code`:
`400 { error: "Datos inválidos" }`, `404 { error: "Extracto no encontrado" }`,
`500 { error: "No se pudo guardar" }`; tests assert them exactly as they are),
`POST /api/card-statements/decisions`,
`PUT|DELETE /api/expenses/[id]`, `POST /api/expenses`,
`POST /api/migrate-card-statements` (now also creates `card_statement_fixes`).
