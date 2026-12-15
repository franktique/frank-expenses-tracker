# Quickstart: validate Business Income Projections

How to prove the feature works end to end. Contracts:
[api.md](./contracts/api.md), [ui.md](./contracts/ui.md); data:
[data-model.md](./data-model.md).

## 1. Prerequisites

- Node 20, pnpm 10 (`corepack enable`).
- `.env.local` with `DATABASE_URL_NEW` (Neon), `SESSION_SECRET`, `FRANK_PWD`
  (locally `123`).
- For the persistence and browser layers: `TEST_DATABASE_URL` pointing to a
  **dedicated Neon test branch** (never the real data).
- Browser layer only: `@playwright/test` and `@axe-core/playwright` installed —
  **pending the user's approval** (research R12), then
  `pnpm exec playwright install chromium`.

## 2. Start and migrate

```bash
pnpm install
pnpm dev                                    # http://localhost:3000
curl -c /tmp/sesion -H 'Content-Type: application/json' \
  -d '{"password":"123"}' http://localhost:3000/api/auth/login
curl -b /tmp/sesion -X POST http://localhost:3000/api/migrate-business-projections
# → {"success":true,"created":true}   (second call: "created":false)
```

## 3. Sample data (same commands as the README)

```bash
curl -b /tmp/sesion -H 'Content-Type: application/json' \
  -d '{"name":"Meta conservadora","targetAmount":10000000,
       "calendar":{"weeksPerMonth":4,"daysPerWeek":5,"hoursPerDay":8},
       "splitMode":"equal",
       "streams":[{"name":"Consultoría","percentage":null,"calendar":null},
                  {"name":"Tienda online","percentage":null,"calendar":null}]}' \
  http://localhost:3000/api/business-projections | jq '.breakdown'
# totals 10000000 / 2500000 / 500000 / 62500; each stream 5000000 / 1250000 / 250000 / 31250

curl -b /tmp/sesion -H 'Content-Type: application/json' \
  -d '{"name":"Meta agresiva","targetAmount":20000000,
       "calendar":{"weeksPerMonth":4,"daysPerWeek":5,"hoursPerDay":8},
       "splitMode":"percentage",
       "streams":[{"name":"Consultoría","percentage":70,"calendar":{"daysPerWeek":3,"hoursPerDay":4}},
                  {"name":"Tienda online","percentage":30,"calendar":null}]}' \
  http://localhost:3000/api/business-projections | jq '.breakdown.streams[0]'
# {"monthly":14000000,"weekly":3500000,"daily":1166667,"hourly":291667}
```

## 4. Scenarios to check

| # | Story | Action | Expected |
|---|---|---|---|
| 1 | US1 | `/simular-ingresos/nuevo`, type `10.000.000` | weekly $ 2.500.000, daily $ 500.000, hourly $ 62.500, no save needed |
| 2 | US1 | days 5 → 6 | weekly unchanged; daily $ 416.667; hourly $ 52.083 |
| 3 | US1 | target `10,000,000` / `1.5` / `0` | inline error, amounts "—" |
| 4 | US2 | add stream, equal split | each stream 5.000.000 / 1.250.000 / 250.000 / 31.250; totals = target |
| 5 | US2 | 3 streams → "Por porcentaje" | 33,33 / 33,33 / 33,34 |
| 6 | US2 | 70 / 20 | rows show own amounts; "Reparto incompleto: falta 10 %"; Guardar disabled |
| 7 | US4 | stream 50 %, own calendar 3 d × 4 h | that row daily 416.667 (5.000.000 ÷ 12), hourly 104.167; totals still 500.000 / 62.500 |
| 8 | US3 | save, reload page | same inputs and amounts (SC-005) |
| 9 | US3 | duplicate | "<nombre> (copia)", independent |
| 10 | US3 | compare the two sample scenarios | "Meta agresiva" diff +$ 62.500 (+100 %) hourly vs reference |
| 11 | US3 | open scenario in two tabs, save in A, then save in B | B shows conflict dialog; DB unchanged by B |

Concurrency by curl (scenario 11 without a browser):

```bash
ID=$(curl -s -b /tmp/sesion http://localhost:3000/api/business-projections | jq -r '.scenarios[0].id')
BODY=$(curl -s -b /tmp/sesion http://localhost:3000/api/business-projections/$ID \
  | jq '{name,targetAmount,calendar,splitMode,streams,expectedRevision:.revision}')
curl -s -b /tmp/sesion -X PUT -H 'Content-Type: application/json' -d "$BODY" \
  http://localhost:3000/api/business-projections/$ID | jq '.revision'      # rev + 1
curl -s -b /tmp/sesion -X PUT -H 'Content-Type: application/json' -d "$BODY" \
  http://localhost:3000/api/business-projections/$ID | jq '.errorCode'     # "REVISION_CONFLICT"
```

## 5. Gates

```bash
pnpm check              # lint+format → types → unit → integration → build → e2e
# or each part:
pnpm check:lint
pnpm check:types        # baseline of pre-existing errors recorded; feature adds none
pnpm test:unit
pnpm test:integration   # needs TEST_DATABASE_URL for the persistence suite
pnpm build
pnpm test:e2e           # desktop + phone projects, axe scan, parallel workers
```

Expected: everything green except any pre-existing `tsc`/lint errors outside the
feature, reported as an open risk (Constitution V). `pnpm check` runs every part
even after a failure and prints a per-part summary. Stop `pnpm dev` before
`pnpm test:e2e` (it builds and serves on port 3100 against `TEST_DATABASE_URL`).
