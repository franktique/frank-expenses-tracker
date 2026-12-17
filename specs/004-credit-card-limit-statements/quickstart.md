# Quickstart: validate the feature

## Prerequisites

- `.env.local` with `DATABASE_URL_NEW` (dev database). For the persistence
  and browser suites also `TEST_DATABASE_URL` (a Neon branch for tests only,
  see README).
- `pnpm install`, `pnpm dev` → http://localhost:3000, password `123`.
- One real PDF per supported bank (Nu, Falabella CMR, Davivienda) kept
  outside the repo.

## Setup (once)

```bash
# log in and keep the cookie (docs/fix-protect-routes.md)
curl -c /tmp/c -X POST localhost:3000/api/auth/login -H 'Content-Type: application/json' -d '{"password":"123"}'
curl -b /tmp/c -X POST localhost:3000/api/migrate-credit-card-limit
curl -b /tmp/c -X POST localhost:3000/api/migrate-card-statements   # creates card_statement_fixes
curl -b /tmp/c localhost:3000/api/migrate-credit-card-limit          # migration_completed: true
```

## Automated checks

```bash
pnpm test lib/card-statements lib/debt-tracking components/debt-tracking components/card-statements
pnpm test app/api/debt-obligations app/api/card-statements app/api/credit-cards app/api/migrate-credit-card-limit
pnpm test:integration     # needs TEST_DATABASE_URL
pnpm test:e2e             # needs Playwright approval (see plan, open item)
pnpm check                # full gate
```

## Scenarios (manual / smoke)

| # | Do | Expect |
|---|---|---|
| 1 | `/seguimiento-deudas` → Tarjetas | Every active card shows, with or without debts; inactive only with debts/statements, labeled "inactiva". |
| 2 | Pencil on a card → `10000000` → Guardar | "Cupo total $10.000.000"; `/tarjetas-credito` form shows the same value. |
| 3 | Card with debts summing $3.200.000, no statement | "Cupo disponible $6.800.000", "32 % usado", "según deudas registradas". |
| 4 | Limit `-5`, `1,5`, `abc` | Rejected with Spanish message; nothing saved. Empty or `0` → "Sin cupo registrado". |
| 5 | Balance > limit | Negative available, > 100 %, "Sobrecupo" alert. |
| 6 | "Extractos (0)" → load Nu PDF | Detail shows cutoff, range, due date, pago total, mínimo, saldo total, movements; button now "Extractos (1)"; header balance "según extracto del …". |
| 7 | Load the next month's PDF | Panel opens the newest; older selectable in the list. |
| 8 | Re-load the same PDF | Toast "Reemplazó…"; previous decisions kept. |
| 9 | Load another card's PDF from this card | Mismatch dialog; Cancelar saves nothing. |
| 10 | Load a non-supported bank PDF | Message lists Nu, Banco Falabella, Davivienda; nothing saved. |
| 11 | `/conciliacion` for the due month | The same statement appears; delete it there → gone from the panel too. |
| 12 | Register a cash expense with a statement charge's value/name, reload | Auditoría: "Tipo de pago incorrecto"; "Cambiar a crédito con esta tarjeta" → confirm → resolved, counts "Resueltas 1"; Conciliación shows it under "En otra tarjeta" before the fix, as before the feature. |
| 13 | Unregistered charge → Registrar gasto | Prefilled date, value, merchant, crédito with this card; category required; period of the purchase month; expense saved without source fund; fund balances unchanged; Deshacer removes it. |
| 14 | Gastos y presupuesto with a budget in the payment category | Pago total / mínimo vs presupuestado vs pagado, differences; two cards sharing the category → sum. Due month without period → "sin periodo". |
| 15 | Window 360 px | Panel full screen, movements as stacked cards, every action available. |

Expected API shapes: [contracts/api.md](./contracts/api.md). Entities:
[data-model.md](./data-model.md).
