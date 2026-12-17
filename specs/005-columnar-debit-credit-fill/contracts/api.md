# API Contract changes: Debit/Credit split and actuals preload

Delta over `specs/001-simulacion-columnar/contracts/api.md`. Conventions,
error body (`{ error, code, field? }`), `baseRevision`/`conflict` and amount
strings are unchanged. Every route keeps using `sql` from `@/lib/db`.

Test rule for errors (research D17): assert `status` and `toEqual` on the full
body `{ error, code, field? }` (= message, errorCode, errorDetails).

---

## New: `POST /api/migrate-columnar-payment-split`

Idempotent. Adds `columnar_plan_cells.payment_type` (existing cells → `debit`),
its CHECK and the 3-column PK (data-model §1).

→ `200`
```json
{
  "success": true,
  "message": "Migración Débito/Crédito del plan columnar aplicada",
  "cells": { "debit": 412, "credit": 0 }
}
```
→ `500 { "success": false, "error": "<postgres message>" }` (same shape as the
other migration endpoints, e.g. when `columnar_plan_cells` does not exist).

`GET` → `405 { "success": false, "error": "Este endpoint solo acepta POST. Usa POST /api/migrate-columnar-payment-split." }`

Second call: `200` with the same counts and no schema change.

---

## Changed: `GET /api/columnar-plans/[id]`

`cells[]` items gain `paymentType`:

```json
{ "rowId": "uuid", "monthKey": 24324, "paymentType": "credit", "amount": "50000" }
```

`plan.viewState` may contain `"paymentView": "split" | "total"`.

## Changed: `PATCH /api/columnar-plans/[id]`

`viewState.paymentView` accepted (`"split" | "total"`); anything else →
`400 { error: <zod message>, code: "VALIDATION", field: "viewState.paymentView" }`.
Saving only `viewState` still does not bump `revision`.

## Changed: `PUT /api/columnar-plans/[id]/cells` ✎

```json
{
  "baseRevision": 12,
  "changes": [
    { "rowId": "uuid", "monthKey": 24324, "paymentType": "debit",  "amount": "100000" },
    { "rowId": "uuid", "monthKey": 24324, "paymentType": "credit", "amount": "50000" },
    { "rowId": "uuid", "monthKey": 24325, "paymentType": "credit", "amount": "0" }
  ],
  "createRows": []
}
```

- `paymentType`: `"debit" | "credit"`, default `"debit"` when omitted; any
  other value → `400 VALIDATION` with `field: "changes.<i>.paymentType"`.
- Dedup key is `(rowId, monthKey, paymentType)`: last one wins.
- Upsert `ON CONFLICT (row_id, month_key, payment_type)`; `"0"` deletes only
  that payment type's cell.
- A `credit` change on an Income/Saving row (also a row created in the same
  batch) is dropped and counted in `skipped`.

→ `200 { revision, conflict, applied, skipped }` (unchanged shape).

## Changed: `POST /api/columnar-plans/[id]/months` ✎ (`duplicateToNext`)

Copies every payment type of `sourceMonthKey`; `cells[]` in the response
include `paymentType`. `append|prepend|appendYear` and `DELETE …/months`
unchanged in contract (DELETE removes every payment type of the month).

## Changed: `POST /api/columnar-plans/[id]/duplicate`

Copies `payment_type` with each cell. Contract unchanged.

## Changed: `GET /api/columnar-plans/[id]/actuals`

Budget and real spending split by payment type (bucket: `credit` → credit,
anything else → debit). Real spending = all methods, no `pending`, no
transfers (`destination_fund_id IS NULL`) — the SQL lives once in
`lib/columnar-plan/actual-amounts.ts`.

```json
{
  "months": [{
    "monthKey": 24324,
    "periodId": "uuid",
    "incomeTotal": "8000000",
    "categories": [{
      "categoryId": "uuid",
      "budgetDebit": "300000", "budgetCredit": "100000",
      "spentDebit": "50000",   "spentCredit": "40000"
    }]
  }],
  "warnings": ["DUPLICATE_PERIOD:24324"]
}
```

Errors unchanged: `404 { error: "Plan no encontrado", code: "PLAN_NOT_FOUND" }`,
`500 { error: "Error interno del servidor", code: "INTERNAL" }`.

## Changed: `GET /api/columnar-plans/[id]/preload-source`

Query: `type=simulation|period|period_actuals`, `sourceId`.

| `type` | UI label | `sourceId` | categories `debit` / `credit` | incomes |
|---|---|---|---|---|
| `simulation` | "Simulación" | integer id | `efectivo − ahorro_efectivo` / `credito − ahorro_credito`, each clamped ≥ 0 | `simulation_incomes` |
| `period` | "Presupuesto de un periodo" | period uuid | `budgets` (cash+debit+other / credit) | `incomes` of the period, grouped by description |
| `period_actuals` | "Gastos reales de un periodo" | period uuid | spending (cash+debit+other / credit), no pending, no transfers | same as `period` |

```json
{
  "source": { "type": "period_actuals", "id": "uuid", "name": "Enero 2027" },
  "categories": [
    { "categoryId": "uuid", "categoryName": "Mercado", "debit": "50000", "credit": "40000" }
  ],
  "incomes": [{ "name": "Salario", "amount": "8000000" }],
  "warnings": ["NEGATIVE_CLAMPED:<categoryId>:credit"]
}
```

A category appears when it has a row in either bucket; the missing bucket is
`"0"`. Ordered by `categoryName`.

Errors:
- `type` missing/unknown → `400 { error: <zod message>, code: "VALIDATION", field: "type" }`
- `sourceId` empty → `400 { …, code: "VALIDATION", field: "sourceId" }`
- bad id format or not found → `404 { error: "Fuente de precarga no encontrada", code: "SOURCE_NOT_FOUND" }`
- invalid plan id → `404 { error: "Plan no encontrado", code: "PLAN_NOT_FOUND" }`
- `500 { error: "Error interno del servidor", code: "INTERNAL" }`

---

## Route → test file

| Route | Test (sql mocked) |
|---|---|
| `app/api/migrate-columnar-payment-split/route.ts` | `app/api/migrate-columnar-payment-split/__tests__/route.test.ts` (new) |
| `…/[id]/cells` | `app/api/columnar-plans/__tests__/cells.test.ts` |
| `…/[id]` (GET, PATCH viewState) | `…/__tests__/plans.test.ts` |
| `…/[id]/months` | `…/__tests__/months.test.ts` |
| `…/[id]/duplicate` | `…/__tests__/duplicate.test.ts` |
| `…/[id]/actuals` | `…/__tests__/actuals.test.ts` |
| `…/[id]/preload-source` | `…/__tests__/preload-source.test.ts` |
| `lib/columnar-plan/actual-amounts.ts` | `lib/columnar-plan/__tests__/actual-amounts.test.ts` (new) |
| `lib/columnar-plan/db.ts` (`loadPlanDetail`) | `lib/columnar-plan/__tests__/db-helpers.test.ts` |

Persistence (real DB, `TEST_DATABASE_URL`):
`tests/integration/columnar-payment-split/*.int.test.ts`.
