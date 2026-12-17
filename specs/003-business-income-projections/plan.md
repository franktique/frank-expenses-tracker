# Implementation Plan: Business Income Projections (what-if)

**Branch**: `franktique/feat/bussines-projections` | **Date**: 2026-12-15 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `specs/003-business-income-projections/spec.md`

## Summary

A new simulator, **Proyectar Ingresos** (`/simular-ingresos`), where the user
types a monthly income target and sees it broken down per week, working day and
working hour from an editable work calendar (4 × 5 × 8 by default), split
across 1–20 income streams (equal or by percentage), each stream optionally
with its own days/hours. Projections are saved as named what-if scenarios that
can be reopened, renamed, duplicated, deleted and compared (2–4, against a
reference, in pesos and %).

Technical approach: one table `business_projection_scenarios` that stores
**only inputs** (streams as a JSONB array in the same row, so a save is one
atomic statement on the Neon HTTP client). All amounts come from a single pure
function, `computeBreakdown`, using exact `BigInt` rationals and half-up
rounding at display; the editor, the API responses and the comparison endpoint
all call it. Writes carry `expectedRevision`; a conditional single-statement
`UPDATE` rejects stale saves with `409` (offering "Guardar como copia" /
"Recargar") and reports deletions with `404` ("Guardar como nuevo"). The same
`validateDraft` rules run in the UI (inline errors, blocked save) and on the
server (Zod + `superRefine`). Details in [research.md](./research.md).

## Technical Context

**Language/Version**: TypeScript 5 (strict, `target: ES6`, `lib: esnext` → `BigInt()` calls, no `n` literals), Node 20

**Primary Dependencies**: Next.js 15 App Router, React 18, Radix UI via `components/ui/` (`alert-dialog`, `switch`, `toggle-group`, `checkbox`, `select`, `collapsible`), Tailwind, Zod, lucide-react, `@neondatabase/serverless` through `sql` in `lib/db.ts`. No new runtime dependency.

**Storage**: Neon PostgreSQL — new table `business_projection_scenarios` (see [data-model.md](./data-model.md)), created by `POST /api/migrate-business-projections` with `scripts/create-business-projections-migration.sql` / `scripts/rollback-business-projections.sql`.

**Testing**: Jest + React Testing Library (unit; routes with `sql` mocked), Jest against a Neon test branch (`TEST_DATABASE_URL`, persistence), Playwright + axe (browser, desktop and phone) — the last two dev dependencies **pending approval** (R12). One `pnpm check` command runs all layers (Constitution I).

**Target Platform**: Web, desktop and phone browsers; Next.js serverless (Vercel); `TZ=America/Bogota`.

**Project Type**: Monolithic Next.js web app (UI + API routes in one repo).

**Performance Goals**: every displayed amount updates < 0,5 s after any input change (SC-002) — pure client-side computation, ≤ 20 streams; no network on keystroke.

**Constraints**: only inputs persisted; saves atomic and never silently overwrite (409/404); server validation identical to the UI; amounts exact to the peso (SC-004); comparison without horizontal scroll below 768 px; no changes to shared providers; no dependency added without approval.

**Scale/Scope**: single user; tens of scenarios; ≤ 20 streams each; 1 table, 1 migration, 5 API route files, 4 pages, ~10 components, ~8 lib modules; one product shared-file edit (`components/app-sidebar.tsx`) plus the tooling/config shared files listed in CM4.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

Constitution v1.0.0 (`.specify/memory/constitution.md`) plus `CLAUDE.md` where it does not conflict.

| # | Gate | Pre-design | Post-design |
|---|---|---|---|
| I | One `check` command: lint+format → types → unit → integration → build → browser; each part runnable alone; created in the first task phase; named in README; lint/format skip `smoke-tests/` and `specs/`; browser tests parallel with per-process data | ✅ planned | ✅ scripts `check` (`node scripts/check.mjs`: runs every part in order even after a failure, per-part summary, non-zero exit if any failed, so pre-existing lint/type errors never hide later layers), `check:lint`, `check:types`, `test:unit`, `test:integration`, `test:e2e` (R12); per-worker data namespaces through the API (recorded as a deviation in Complexity Tracking); `.prettierignore` + ESLint ignore for `smoke-tests/`, `specs/` |
| II | Every story ships unit + integration + ≥ 1 browser test of its main flow (desktop and phone) with automated a11y; tests in per-layer folders; no order/clock/fixed-wait dependence | ✅ planned | ✅ layer table in R12; integration layer **N/A for US1 and US2** (client-only calculation: no route and no persistence of their own; T031 asserts no API request and the unauthenticated redirect), US3/US4 have route + persistence tests; US1–US4 each get a Playwright flow in both projects with an axe scan; BigInt makes expected values hand-derivable; `page.clock` where dates show. ⚠️ Browser layer needs `@playwright/test` + `@axe-core/playwright` approval (see Open decisions) |
| III | README starts the app from a clean copy with sample data, services and sample users | ✅ planned | ✅ README section with copy-paste env, install, login, migrate and sample-scenario `curl`s (R13); sample user = the single password login |
| IV | Smoke evidence `smoke-tests/` written by the smoke bot at the end | ✅ not an implementation task | ✅ quickstart §3–§4 and the README commands are what the smoke bot runs; implementation writes no `smoke-tests/` |
| V | No test or lint rule removed, skipped or relaxed | ✅ | ✅ persistence/browser suites **fail** (not skip) without `TEST_DATABASE_URL`/deps; `check:types` not narrowed despite pre-existing errors — baseline recorded, reported as open risk |
| VI | Build what the request names with what it names; cuts listed with reason; named qualities measured | ✅ | ✅ R15: every requested capability is built (target, weeks/days/hours breakdown, split across multiple streams with per-stream weekly/daily/hourly, what-if scenarios). No technology or quality attribute named. **Recortes: none.** |
| C1 | English identifiers, Spanish UI copy | ✅ | ✅ `business_projection_scenarios`, `/api/business-projections`, `computeBreakdown`; copy in [ui.md](./contracts/ui.md) |
| C2 | No new dependencies / scripts without approval (except `check` and its parts) | ✅ | ⚠️ two devDependencies requested, not installed until approved; only `check*`/`test:*` scripts added |
| C3 | Nothing dev-only ships | ✅ | ✅ no seeder, no local DB emulator; sample data is README `curl`s; test-only code lives under `tests/` and `__tests__/` |
| CM1 | DB only via `sql` from `lib/db.ts`; sentinel pattern for optional filters | ✅ | ✅ no optional `WHERE`s; compare uses `id = ANY(${ids}::uuid[])` |
| CM2 | Migration = `app/api/migrate-*/route.ts` + `scripts/create-*-migration.sql` + `scripts/rollback-*.sql`, idempotent; types updated | ✅ | ✅ `migrate-business-projections` (GET/POST/DELETE); `types/business-projections.ts` |
| CM3 | New routes and SQL modules have Jest tests with `sql` mocked; pure lib logic unit-tested | ✅ | ✅ R12 |
| CM4 | Stay inside the feature; shared-file changes listed with reason | ✅ | ✅ only `components/app-sidebar.tsx` (FR-016) and `package.json` scripts/devDeps (Constitution I/II); `.prettierignore`/`.eslintrc.json` ignore entries (Constitution I); `jest.config.js` (ignore `tests/integration/` and `tests/e2e/`) and the new root `jest.integration.config.js` (Constitution II layers); `tests/shared/test-db-guard.ts` + its test (one guard for the persistence and browser suites); `.env.example` (`TEST_DATABASE_URL`) and `README.md` (Constitution I/III). `TabProvider`, `lib/db.ts`, `budget-context`, layout untouched (R8) |
| CM5 | Funds' `current_balance` untouched | ✅ n/a | ✅ projections never touch expenses, incomes or funds |

**Result**: PASS, with the open decision below (it does not change the design; it gates only the browser-test tasks).

### Open decisions for the user (before `/speckit-implement`)

1. **Approve devDependencies `@playwright/test` and `@axe-core/playwright`** (plus `playwright install chromium` locally/CI). Required by Constitution II for browser + accessibility tests. If refused, the browser layer stays red and is reported as an open risk; it is not replaced by a simpler substitute.
2. **Provide `TEST_DATABASE_URL`**: a dedicated Neon branch for the persistence and browser suites. Without it those suites fail and are reported.

## Project Structure

### Documentation (this feature)

```text
specs/003-business-income-projections/
├── plan.md              # This file
├── research.md          # Phase 0: R1–R15 decisions
├── data-model.md        # Phase 1: table, JSON shape, types, rules, transitions
├── quickstart.md        # Phase 1: run + validate guide
├── contracts/
│   ├── api.md           # REST contract, error bodies
│   └── ui.md            # routes, testids, copy, a11y
├── checklists/requirements.md
└── tasks.md             # Phase 2 (/speckit-tasks) — not created here
```

### Source Code (repository root)

```text
types/
└── business-projections.ts            # types, limits, Zod schemas, error codes, Spanish messages

lib/business-projections/
├── rational.ts                        # BigInt rational + half-up / half-away rounding
├── calculate.ts                       # computeBreakdown(draft) — the single shared calculation
├── compare.ts                         # compareScenarios(saved[], refId)
├── validate.ts                        # validateDraft(draft) — shared client/server rules
├── number-format.ts                   # parseTarget, parseDecimal, formatPesos, formatDecimal, toHundredths
├── names.ts                           # graphemeLength, copyName, nextStreamName, duplicates
├── split.ts                           # split-mode transitions, percentage pre-fill
├── draft.ts                           # ProjectionDraft reducer helpers, toScenarioInput, isDirty
├── db.ts                              # SQL + row mapping (list/get/insert/update/rename/delete/duplicate)
├── api-errors.ts                      # { errorCode, message, errorDetails } helper
├── api-client.ts                      # typed fetch wrappers; 409/404/401 outcomes
└── __tests__/                         # unit

app/api/
├── business-projections/
│   ├── route.ts                       # GET list, POST create
│   ├── compare/route.ts               # GET compare
│   ├── [id]/route.ts                  # GET, PUT (save), PATCH (rename), DELETE
│   ├── [id]/duplicate/route.ts        # POST
│   └── __tests__/                     # integration, sql mocked
└── migrate-business-projections/
    ├── route.ts                       # GET status, POST create, DELETE rollback
    └── __tests__/

scripts/
├── check.mjs                          # `pnpm check` runner (Constitution I)
├── create-business-projections-migration.sql
└── rollback-business-projections.sql

app/simular-ingresos/
├── page.tsx                           # list + compare selection
├── nuevo/page.tsx                     # new projection editor
├── [id]/page.tsx                      # saved scenario editor
└── comparar/page.tsx                  # comparison

components/business-projections/
├── projection-editor.tsx              # composes the editor, save flow, dialogs
├── target-field.tsx
├── calendar-fields.tsx
├── split-mode-toggle.tsx
├── streams-table.tsx                  # rows + totals + split notice + warnings
├── stream-row.tsx                     # name, %, own calendar, amounts
├── save-bar.tsx                       # Guardar + blockers
├── conflict-dialogs.tsx               # 409 / 404 / unsaved-changes dialogs
├── scenario-list.tsx                  # rows, rename, duplicate, delete, compare checkboxes
├── comparison-view.tsx                # side-by-side ≥ md, stacked cards < md
└── __tests__/                         # RTL unit

hooks/
├── use-projection-editor.ts           # draft state, derived breakdown/validation (memoized)
├── use-unsaved-changes-guard.ts       # beforeunload + capture-click + popstate (R8)
└── __tests__/

jest.integration.config.js              # (shared, root) next/jest, node env, roots = tests/integration/business-projections, maxWorkers 1

tests/
├── shared/test-db-guard.ts            # (new top-level test helper, used by T003 and T006) assertTestDatabase(): TEST_DATABASE_URL must exist and differ (host + db) from the real DB; unit-tested in shared/__tests__/
├── integration/business-projections/  # real PostgreSQL via TEST_DATABASE_URL
│   ├── global-setup.ts                # guard + env override only; no DB, no app imports
│   ├── setup-env.ts                   # per worker: .env.local, guard, DATABASE_URL_NEW = TEST_DATABASE_URL
│   ├── setup-db.ts                    # beforeAll: migrate route POST, purge int-% rows older than 1 h
│   └── *.int.test.ts
└── e2e/
    ├── playwright.config.ts           # projects: desktop 1280×800, phone 390×844; fullyParallel
    ├── fixtures.ts                    # login, per-worker prefix, API data setup/cleanup, axe helper
    ├── global-setup.ts                # login, migrate via API, purge e2e- rows older than 1 h via API
    ├── global-teardown.ts             # delete this run's runId rows via API
    └── business-projections/*.spec.ts # US1–US4 flows

components/app-sidebar.tsx             # (shared) + "Proyectar Ingresos" entry
package.json                           # (shared) check/test:* scripts; devDeps after approval
.prettierignore, .eslintrc.json        # (shared) ignore smoke-tests/, specs/
README.md                              # (shared) start-up, sample data, check command
```

**Structure Decision**: Follows the repo's per-feature layout (`types/`,
`lib/<feature>/`, `app/api/<feature>/`, `app/<page>/`,
`components/<feature>/`, `hooks/`), mirroring `columnar-plan`. Only the
database-backed integration suite and the browser suite live under a new
top-level `tests/`, because they need their own runner configuration and must
stay out of the plain `pnpm test` run (Constitution II: per-layer folders).

## Implementation phases (guide for `/speckit-tasks`)

0. **Gates setup** (Constitution I): `check` + part scripts, ignore entries,
   record `tsc` baseline, Jest config split (unit/integration), Playwright
   config + fixtures (after approval), README "check" section.
1. **Foundation**: types + limits + messages; `rational`, `number-format`,
   `names`, `validate`, `calculate` with unit tests; migration route + SQL
   scripts + test.
2. **US1 (P1)**: editor with target + calendar + totals row; `/nuevo` page;
   sidebar entry; browser flow.
3. **US2 (P1)**: streams, split modes, transitions, notices, warnings; browser
   flow.
4. **US3 (P2)**: `db.ts`, all API routes (sql-mocked tests + persistence
   suite incl. concurrent saves), list page, save/rename/duplicate/delete,
   conflict/deleted dialogs, unsaved-changes guard, session-expiry notice,
   compare endpoint + page (desktop + phone); browser flows incl. two-tab
   conflict and phone comparison without horizontal scroll.
5. **US4 (P3)**: per-stream calendar in editor and calculation; browser flow.
6. **Polish**: README section (start-up, sample `curl`s), a11y fixes from axe,
   `git diff --stat` review, final report listing shared-file changes and open
   risks.

## Complexity Tracking

No constitution violations to justify. One reading of Constitution I (per-worker data, last row) is recorded as a deviation. Deliberate choices that look unusual:

| Choice | Why needed | Simpler alternative rejected because |
|---|---|---|
| Streams as JSONB in the scenario row | Atomic save + revision check in one statement on the Neon HTTP client, which has no multi-statement transactions through `lib/db.ts` (R1) | Child table needs a multi-statement write or a CTE chain; `lib/db.ts` is shared and must not change |
| `BigInt` rationals | Exact amounts and deterministic .5 rounding up to 1e12 pesos (SC-004) | Floats break at the rounding boundary; a decimal lib is a new dependency |
| Capture-phase click guard | Warn before leaving via sidebar or in-app tabs without editing `TabProvider` (R8) | Guard API in `TabProvider` changes a shared provider |
| Per-worker name prefix in a shared test-branch table instead of a database/schema per worker (Constitution I "sus propios datos") | Each worker creates, asserts on and deletes only its `e2e-w<n>-<runId>` rows; `runId` isolates concurrent runs; teardown cleans the run | The Neon HTTP driver in shared `lib/db.ts` has no per-connection `search_path`, and a Neon branch per worker needs API provisioning (R12). Cost: `bp-empty` and `bp-migration-needed` are covered only by RTL (T053), not in the browser |
| Separate `tests/` runner configs | Persistence and browser layers need a DB/app server and their own configs (Constitution II) | Mixing them into `pnpm test` would break the no-DB unit run |
