# Quickstart: validate Debit/Credit, actuals preload and fill handle

Runnable checks that prove the feature end to end. Contracts:
[contracts/api.md](./contracts/api.md), [contracts/ui.md](./contracts/ui.md);
model: [data-model.md](./data-model.md).

## 0. Prerequisites

- `.env.local` with `DATABASE_URL_NEW` (local/dev Neon branch).
- `pnpm install`, `pnpm dev` → http://localhost:3000, password `123`.
- At least one existing columnar plan with values (created before applying the
  migration) and one period with expenses in cash, debit and credit, one
  pending expense and one fund transfer in the same category.
- API calls need the session cookie (see `docs/fix-protect-routes.md`):

```bash
curl -s -c /tmp/ct.txt -X POST http://localhost:3000/api/auth/login \
  -H 'Content-Type: application/json' -d '{"password":"123"}'
```

## 1. Migration keeps old values in Débito (FR-002, SC-001)

```bash
# Before: note a plan's cells
curl -s -b /tmp/ct.txt http://localhost:3000/api/columnar-plans/<planId> | jq '.cells | length'
curl -s -b /tmp/ct.txt -X POST http://localhost:3000/api/migrate-columnar-payment-split | jq
# Expected: success true, cells.debit = previous total cell count, cells.credit = 0
curl -s -b /tmp/ct.txt -X POST http://localhost:3000/api/migrate-columnar-payment-split | jq
# Expected: same response (idempotent)
curl -s -b /tmp/ct.txt http://localhost:3000/api/columnar-plans/<planId> | jq '[.cells[] | .paymentType] | unique'
# Expected: ["debit"], same count and amounts as before
```

In the browser the plan's totals, Net and Saldo acumulado are identical to
before.

## 2. Split a value (US1)

1. Open the plan → toggle shows "Débito/Crédito"; each month has Débito and
   Crédito under it; Ingresos/Ahorros show one cell spanning both.
2. In an expense row, Débito ene = 100 000; type 50 000 in Crédito ene.
   Hover → "Débito $100.000 · Crédito $50.000 · Total $150.000".
3. Gastos row: Débito/Crédito subtotals; "Total <año>" shows D/C/T.
4. Neto del mes decreases by 100 000 only (credit does not reduce it).
5. ←/→ walks Débito ene → Crédito ene → Débito feb; on Ingresos jumps month
   to month; ↑/↓ keeps the subcolumn.
6. Paste a 2×4 block from Excel at Débito ene → lands on D ene, C ene, D feb,
   C feb.
7. "Solo total": one column per month; expense cells read-only with tooltip
   "Cambia a Débito/Crédito para editar". Reload → still "Solo total".
   Switch back.
8. Ctrl+Z / Ctrl+Shift+Z per subcolumn; reload → values persisted.
9. "Comparar con real" on → real budget and real spending per subcolumn.
10. Export Excel → per month columns "Débito", "Crédito", "Total"; Ingresos
    values only under "Total".

## 3. Preload from real spending (US2)

1. "Precargar…" → type list: "Presupuesto de un periodo", "Gastos reales de un
   periodo", "Simulación", "Otro mes del mismo plan".
2. "Gastos reales de un periodo", pick the prepared period, Desde = Hasta = one
   month, "Reemplazar todo".
3. Preview: the prepared category shows Débito = cash + debit, Crédito =
   credit; pending and transfer not counted. Incomes = period incomes.
4. Apply → values in both subcolumns; one Ctrl+Z restores everything.
5. "Solo celdas vacías" over a month where Débito has a value and Crédito is
   empty → only Crédito changes.

API check:

```bash
curl -s -b /tmp/ct.txt "http://localhost:3000/api/columnar-plans/<planId>/preload-source?type=period_actuals&sourceId=<periodId>" | jq
```

## 4. Fill handle (US3)

1. Focus Crédito ene (80 000) → small square at its bottom-right corner.
2. Drag to abr → Crédito feb–abr highlighted, tooltip "Hasta: abr <año>";
   release → Crédito feb–abr = 80 000, Débito unchanged; bar
   "3 celdas rellenadas".
3. Ctrl+Z once → all three revert.
4. Click "Seleccionar ene" in the header → drag to jun → every visible row
   copies Débito and Crédito of ene to feb–jun.
5. Start a drag and press Esc → nothing changes.
6. Collapse a year inside the range, drag past it → message includes
   "M en años colapsados".
7. Focus a cell, press Ctrl+Shift+→ (⌘+Shift+→) → fills to the last month.
   "Atajos de teclado" lists it.
8. Reload → filled values persisted.

## 5. Automated gates

```bash
# Implementer: scoped checks on the touched areas only
pnpm test lib/columnar-plan hooks components/columnar-plan app/api/columnar-plans app/api/migrate-columnar-payment-split types/__tests__/columnar-plan.test.ts
pnpm exec jest -c jest.integration.config.js tests/integration/columnar-payment-split   # needs TEST_DATABASE_URL
pnpm exec next lint --file <touched files> && pnpm exec prettier --check <touched files>
npx tsc --noEmit                # nothing new in touched files
git diff --stat main...

# Gate reviewer only: full gate (browser part blocked until O1 is approved)
pnpm check
```
