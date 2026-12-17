# Tasks: Business Income Projections (what-if)

**Input**: Design documents from `specs/003-business-income-projections/` — [spec.md](./spec.md), [plan.md](./plan.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/api.md](./contracts/api.md), [contracts/ui.md](./contracts/ui.md), [quickstart.md](./quickstart.md)

**Tests**: REQUIRED. Constitution II: every story ships unit + integration + at least one browser flow (desktop 1280×800 and phone 390×844) with an axe scan. Tests are written first within each phase and must fail before the implementation.

**Organization**: Phase 1 = Gates setup (plan phase 0), Phase 2 = Foundation (plan phase 1), Phases 3–6 = US1…US4 (plan phases 2–5), Phase 7 = Polish (plan phase 6).

## Format: `- [ ] T### [P?] [Story?] Description with file path`

- **[P]**: different files, no dependency on an incomplete task.
- **[US#]**: user story from spec.md (story phases only).
- **⛔ BLOCKED-ON-APPROVAL**: depends on a user decision (devDependencies `@playwright/test` + `@axe-core/playwright`, or `TEST_DATABASE_URL`). Do NOT install, and do NOT replace with jsdom/mock substitutes. If approval is refused, leave the task unchecked and report the browser/persistence layer as an open risk (Constitution V).
- Do not commit; do not create anything under `smoke-tests/` (written by the smoke bot, Constitution IV).

## Path conventions

Repo layout from plan.md: `types/`, `lib/business-projections/`, `app/api/business-projections/`, `app/api/migrate-business-projections/`, `app/simular-ingresos/`, `components/business-projections/`, `hooks/`, `scripts/`, `tests/shared/` (test-DB guard only), `tests/integration/business-projections/`, `tests/e2e/`.

---

## Phase 1: Gates setup (Constitution I, V)

**Purpose**: the single `check` command and its parts exist before any feature code.

- [X] T001 Record the `tsc` baseline: run `npx tsc --noEmit`, save the sorted error list (file:line:code) to `specs/003-business-income-projections/tsc-baseline.txt` and the count in its first line. Do not fix or hide any pre-existing error. Later tasks must add zero errors in feature files (compare with `grep -E "business-projections|simular-ingresos"` on the new run).
- [X] T002 [P] Create `.prettierignore` ignoring `smoke-tests/` and `specs/` (plus existing build/output dirs such as `.next/`, `node_modules/`, `pnpm-lock.yaml`), and add the same two folders to the ignore list in `.eslintrc.json` (`ignorePatterns`). Do not relax any existing rule.
- [X] T003 [P] Split Jest into layers: keep `jest.config.js` running every no-DB test (`pnpm test` unchanged; add `'<rootDir>/tests/(integration|e2e)/'` to its `testPathIgnorePatterns`, since its `**/*.(test|spec).ts` pattern would otherwise pick up `*.int.test.ts` and Playwright specs). Create **`jest.integration.config.js` at the repo root**, built with `next/jest` exactly like `jest.config.js` (`nextJest({ dir: './' })`, so `<rootDir>` stays the repo root and the SWC transform compiles TS; a nested config would need `rootDir` rewritten and the repo has no Babel config), with `testEnvironment: 'node'`, `roots: ['<rootDir>/tests/integration/business-projections']`, `testMatch: ['**/*.int.test.ts']`, the same `@/*` mapper, `maxWorkers: 1` (so `CREATE TABLE IF NOT EXISTS` never runs concurrently on a fresh branch), and **not** `jest.setup.js` (jsdom-only). Test DB isolation, in three pieces: (1) `tests/shared/test-db-guard.ts`, a pure function `assertTestDatabase(testUrl, realUrl)` that throws when `TEST_DATABASE_URL` is missing or names the same database as the real `DATABASE_URL_NEW`: same normalized host (Neon endpoint `ep-…` without `-pooler`) **and** same database name, ignoring query strings such as `?sslmode`. Neon branches usually share the name `neondb`, so the host is what tells them apart. Unit tests go in `tests/shared/__tests__/test-db-guard.test.ts`, which the root `jest.config.js` keeps running because it ignores only `tests/integration/` and `tests/e2e/`. They cover equal host and name, `-pooler` vs direct host, a different branch host, a missing value and an unset real URL. (2) `tests/integration/business-projections/global-setup.ts` (`globalSetup`) runs in Jest's parent process, where `setupFiles` and `moduleNameMapper` do not apply. It loads `.env.local` with `dotenv`: `next/jest` does not load it when `NODE_ENV=test`. Then it calls the guard and sets `process.env.DATABASE_URL_NEW = TEST_DATABASE_URL`, so the workers it spawns inherit that value. It must **not** import app code or touch the database. (3) `tests/integration/business-projections/setup-env.ts` (`setupFiles`) repeats the `.env.local` load, the guard and the override in every worker before anything imports `@/lib/db`: `createSafeClient()` reads the environment at import, and this file is the source of truth. `tests/integration/business-projections/setup-db.ts` (`setupFilesAfterEnv`) has a `beforeAll` that calls the `POST` handler of `app/api/migrate-business-projections/route.ts`, which is idempotent and creates the table on the test branch only. It also deletes rows named `int-%` with `updated_at` older than 1 hour; those are left by crashed runs, and the age limit spares any concurrent run. Test rows are named `int-<runId>-…`. Rule: no module that imports `@/lib/db` may be loaded in `globalSetup` or before `setupFiles`. Neither config may exclude or skip existing tests.
- [X] T004 Create `scripts/check.mjs` (Node built-ins only, `child_process`) and add to `package.json` scripts only: `check` (`node scripts/check.mjs`: runs **every** part in order `check:lint` → `check:types` → `test:unit` → `test:integration` → `build` → `test:e2e` **without stopping at a failure**, streams each part's output unchanged, prints a per-part summary ✅/❌ — `test:e2e` is reported as "no corrió (build rojo)" and counts as failed when `build` failed — shows the current `tsc` error count next to the `tsc-baseline.txt` count, and exits non-zero if any part failed; inside a part with two commands (`check:lint`, `test:integration`) the runner launches each command separately, so a failing `next lint` never skips `prettier --check` and failing mocked route tests never skip the persistence suite, and the part is ❌ if either failed; pre-existing lint/type errors must not prevent the later parts from running, and the parts are never narrowed, Constitution I/V), `check:lint` (`next lint && prettier --check .`), `check:types` (`tsc --noEmit`, not narrowed), `test:unit` (`jest`), `test:integration` (route tests with `sql` mocked via `jest app/api/business-projections app/api/migrate-business-projections` **and** persistence suite via `jest -c jest.integration.config.js`), `test:e2e` (`playwright test -c tests/e2e/playwright.config.ts`). Depends on T001, T002, T003.
- [ ] T005 ⛔ BLOCKED-ON-APPROVAL (devDependencies) Install `@playwright/test` and `@axe-core/playwright` as devDependencies with pnpm, then `pnpm exec playwright install chromium`. Only after the user approves; touches `package.json` and `pnpm-lock.yaml`.
- [ ] T006 ⛔ BLOCKED-ON-APPROVAL (T005) Create `tests/e2e/playwright.config.ts`: `fullyParallel: true`, several workers, projects `desktop` (1280×800) and `phone` (390×844), `webServer` running `pnpm build && pnpm start -p 3100` with `reuseExistingServer: false`, `baseURL` `http://localhost:3100`, and `env` = `{ DATABASE_URL_NEW: TEST_DATABASE_URL, SESSION_SECRET, FRANK_PWD }` (`next start` does not override variables already set, so these win over `.env.local`); the config first loads `.env.local` with `dotenv` (existing devDependency; Playwright does not load it), then calls `assertTestDatabase` imported from `tests/shared/test-db-guard.ts` (the same guard as T003, no second implementation), so it throws before starting when `TEST_DATABASE_URL` is missing or is the same database as `DATABASE_URL_NEW`. The build shares `.next/` with `pnpm dev`, so the README (T009) says to stop `pnpm dev` before `pnpm test:e2e`. No fixed waits. Depends on T005.
- [ ] T007 ⛔ BLOCKED-ON-APPROVAL (T005) Create `tests/e2e/fixtures.ts`: login through `POST /api/auth/login` (password from `FRANK_PWD`), per-worker data prefix `e2e-w<workerIndex>-<runId>`, helpers that create and delete scenarios **through the API only** (`POST`/`DELETE /api/business-projections`), and an `expectNoA11yViolations(page)` helper using `@axe-core/playwright`. Add `tests/e2e/global-setup.ts` (logs in first, since `/api/migrate-*` requires a session, then `POST /api/migrate-business-projections` against the port-3100 server and deletes leftover `e2e-` rows from crashed runs through the API: only rows whose `updatedAt` from `GET /api/business-projections` is older than 1 hour, so a concurrent run's rows are never touched, mirroring the `int-%` rule in T003) and `tests/e2e/global-teardown.ts` (deletes this run's `runId` rows through the API). Every list/order assertion is limited to the worker's own prefixed rows, because `GET /api/business-projections` returns all scenarios. Depends on T005.
- [ ] T008 ⛔ BLOCKED-ON-APPROVAL (`TEST_DATABASE_URL`) Add `TEST_DATABASE_URL` (dedicated Neon test branch, never real data) to `.env.example` with an explanatory comment; the persistence suite and e2e must **fail, not skip,** when it is missing. The value itself is provided by the user.
- [X] T009 Add a "Cómo ejecutar `pnpm check`" section to `README.md` naming `check` and each part script (`check:lint`, `check:types`, `test:unit`, `test:integration`, `test:e2e`), that `check` runs every part even after a failure and summarizes them, the prerequisites (`TEST_DATABASE_URL` on a dedicated Neon branch, Playwright install, stop `pnpm dev` before `test:e2e`), and the known pre-existing `tsc` and lint errors as an open risk (reference `tsc-baseline.txt`). Depends on T004.

**Checkpoint**: `pnpm check:lint`, `pnpm check:types` (baseline only) and `pnpm test:unit` run alone; browser/persistence parts exist but are red until T005–T008 are approved.

---

## Phase 2: Foundation — calculation, validation, migration (blocks all stories)

**Purpose**: the pure, shared logic and the table. No UI.

### Tests first

- [X] T010 [P] Unit tests `lib/business-projections/__tests__/rational.test.ts`: BigInt rational add/mul/div, half-up rounding to whole pesos (…,5 → up), half-away rounding for negative differences, values up to 1.000.000.000.000, no float use. Expected values derived by hand.
- [X] T011 [P] Unit tests `lib/business-projections/__tests__/number-format.test.ts`: `parseTarget` accepts `10000000`, `10.000.000`, `$ 10.000.000`; rejects `1.5`, `10.000.00`, `10,000,000`, `10,5` with `TARGET_FORMAT`, never reinterpreting; `parseDecimal` accepts `4,33` and `4.33` as 433 hundredths, rejects `4,333` with `TOO_MANY_DECIMALS`; `formatPesos` → `$ 2.500.000`; `formatDecimal` keeps `5,5`; reformat on blur only when valid.
- [X] T012 [P] Unit tests `lib/business-projections/__tests__/names.test.ts`: `graphemeLength` counts user-visible characters (emoji, accents), trimming, `copyName("X")` → `X (copia)`, `X (copia) (copia)`, base cut so the suffix fits whole in 100, `nextStreamName` gives smallest free N (`Flujo 1`,`Flujo 3` → `Flujo 2`), duplicate detection trimmed + case-insensitive.
- [X] T013 [P] Unit tests `lib/business-projections/__tests__/validate.test.ts`: every row of the data-model validation table (codes `TARGET_REQUIRED`, `TARGET_FORMAT`, `TARGET_RANGE`, `DECIMAL_FORMAT`, `TOO_MANY_DECIMALS`, `RANGE`, `PERCENT_REQUIRED`, `NAME_REQUIRED`, `NAME_TOO_LONG`, `STREAMS_MAX`, `SPLIT_INCOMPLETE`), inclusive limits (weeks 1–5, days 1–7, hours 1–24, 0–100 %), split total 9999–10001 hundredths complete, warnings `DUPLICATE_STREAM_NAME`/`ZERO_PERCENT_STREAM` do not block `canSave`, partial stream calendar rejected. Server-side numeric conversion (`toHundredths(value: number)` via `String(value)` → `parseDecimal`, never `x * 100`): 0.29 → 29, 4.33 → 433, 33.33 → 3333 accepted; 4.335, 1e-7, 1e21, NaN/Infinity rejected; `-0` stringifies to `"0"`, so it is accepted as 0 in a percentage (raising the `ZERO_PERCENT_STREAM` warning) and rejected with `RANGE` in weeks, days and hours (no special `Object.is(v, -0)` rule); target accepted only when `Number.isSafeInteger` and 1…1e12 (1000000000000.01 rejected), never through `parseTarget`.
- [X] T014 [P] Unit tests `lib/business-projections/__tests__/calculate.test.ts`: 10.000.000 with 4×5×8 → 10.000.000 / 2.500.000 / 500.000 / 62.500; days 6 → daily 416.667, hourly 52.083, weekly unchanged; two equal streams 5.000.000 / 1.250.000 / 250.000 / 31.250; target 20.000.000 split 70/30 with the 70 % stream on its own calendar 3 d × 4 h → that stream 14.000.000 / 3.500.000 / 1.166.667 / 291.667; totals row always from the shared calendar; incomplete percentages keep stream amounts and report `split.gap`; invalid percentage → that stream's amounts `null`; invalid own calendar → only daily/hourly `null`; one stream = 100 %; `null` when target empty.
- [X] T015 [P] Unit tests `lib/business-projections/__tests__/split.test.ts`: equal→percentage pre-fill `floor(10000/n)/100` with remainder to last (3 streams → 33,33 / 33,33 / 33,34); add stream in percentage mode starts at 0; percentage→equal sets all percentages to `null`; equal add/remove keeps 1/n.
- [X] T016 [P] Route test `app/api/migrate-business-projections/__tests__/route.test.ts` (`sql` mocked): `GET` returns `migrated`/`not_migrated`, `POST` is idempotent (`created` true then false), `DELETE` returns `dropped`; error bodies use `{ errorCode, message, errorDetails }`.

### Implementation

- [X] T017 [P] Create `types/business-projections.ts`: `SplitMode`, `StreamCalendar`, `IncomeStream`, `WorkCalendar`, `ScenarioInput`, `Scenario`, `ScenarioSummary`, `PeriodAmounts`, `Breakdown` exactly as in data-model.md; `BUSINESS_PROJECTION_LIMITS` (`TARGET_MAX = 1_000_000_000_000`, `STREAMS_MAX = 20`, `STREAMS_MIN = 1`, `SCENARIO_NAME_MAX = 100`, `STREAM_NAME_MAX = 60`, `COMPARE_MIN = 2`, `COMPARE_MAX = 4`, `PERCENT_TOLERANCE_HUNDREDTHS = 1`, `DEFAULT_CALENDAR = { weeksPerMonth: 4, daysPerWeek: 5, hoursPerDay: 8 }`); error-code union and Spanish message map from the validation table and api.md; Zod schemas for `ScenarioInput` (stream `percentage`: "`null` when `split_mode = 'equal'`; 0–100 with ≤ 2 decimals when `'percentage'`"; stream `calendar`: "`null` = uses the scenario calendar; otherwise **both** `daysPerWeek` (1–7) and `hoursPerDay` (1–24), ≤ 2 decimals each. Never `weeksPerMonth`"; names "trimmed, 1–60 graphemes" / 1–100).
- [X] T018 [P] Create `lib/business-projections/rational.ts` (T010 passes): `BigInt()` calls only, no `n` literals (target ES6).
- [X] T019 [P] Create `lib/business-projections/number-format.ts`: `parseTarget`, `parseDecimal`, `formatPesos`, `formatDecimal`, and `toHundredths(value: number)` for server-side JSON numbers (`String(value)` → `parseDecimal`, research R5; T011 passes, T013 covers `toHundredths`). Depends on T017.
- [X] T020 [P] Create `lib/business-projections/names.ts`: `graphemeLength` (`Intl.Segmenter` with fallback), `copyName`, `nextStreamName`, duplicate-name detection (T012 passes). Depends on T017.
- [X] T021 Create `lib/business-projections/calculate.ts`: `computeBreakdown(draftOrInput)` per research R3/R4, using `rational.ts`; the only place amounts are computed (T014 passes). Depends on T017, T018.
- [X] T022 Create `lib/business-projections/validate.ts`: `validateDraft(draft)` returning field errors, split notice, warnings, `canSave`, blocker list; same function used by the server (Zod `superRefine` calls it); target validation per R5/R6 (T013 passes). Depends on T017, T019, T020.
- [X] T023 [P] Create `lib/business-projections/split.ts`: equal↔percentage transitions and percentage pre-fill (T015 passes). Depends on T017.
- [X] T024 [P] Create `lib/business-projections/api-errors.ts`: helper building `{ errorCode, message, errorDetails }` bodies for `VALIDATION_ERROR` 400, `SCENARIO_NOT_FOUND` 404, `REVISION_CONFLICT` 409, `TABLE_NOT_FOUND` 503 (`errorDetails.migrationEndpoint`), `INTERNAL_ERROR` 500. Depends on T017.
- [X] T025 [P] Create `scripts/create-business-projections-migration.sql`: table `business_projection_scenarios` with `id UUID PK DEFAULT gen_random_uuid()`, `name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 400)`, `target_amount BIGINT NOT NULL CHECK (target_amount BETWEEN 1 AND 1000000000000)`, `weeks_per_month NUMERIC(3,2) NOT NULL DEFAULT 4 CHECK (weeks_per_month BETWEEN 1 AND 5)`, `days_per_week NUMERIC(3,2) NOT NULL DEFAULT 5 CHECK (days_per_week BETWEEN 1 AND 7)`, `hours_per_day NUMERIC(4,2) NOT NULL DEFAULT 8 CHECK (hours_per_day BETWEEN 1 AND 24)`, `split_mode TEXT NOT NULL DEFAULT 'equal' CHECK (split_mode IN ('equal','percentage'))`, `streams JSONB NOT NULL CHECK (jsonb_typeof(streams) = 'array' AND jsonb_array_length(streams) BETWEEN 1 AND 20)`, `revision INTEGER NOT NULL DEFAULT 0`, `created_at`/`updated_at TIMESTAMPTZ NOT NULL DEFAULT now()`; index `idx_business_projection_scenarios_updated_at (updated_at DESC)`; all `IF NOT EXISTS`.
- [X] T026 [P] Create `scripts/rollback-business-projections.sql` dropping the index and table (`IF EXISTS`).
- [X] T027 Create `app/api/migrate-business-projections/route.ts` with `GET` (status), `POST` (idempotent create, `{ success, created }`), `DELETE` (rollback, `{ success, dropped }`), using `sql` from `@/lib/db` (T016 passes). Depends on T024, T025, T026.

**Checkpoint**: `pnpm test:unit` green for all Foundation tests; `POST /api/migrate-business-projections` creates the table twice without error (quickstart §2).

---

## Phase 3: User Story 1 — Break a monthly target into weeks, days and hours (P1) 🎯 MVP

**Goal**: type a target, edit the shared calendar, see weekly/daily/hourly instantly.

**Independent Test**: target `10.000.000` with 4×5×8 shows 2.500.000 / 500.000 / 62.500 without saving; days 5→6 changes daily/hourly only; invalid values show inline errors and no amounts (quickstart §4 rows 1–3).

### Tests first

- [X] T028 [P] [US1] Unit tests `lib/business-projections/__tests__/draft.test.ts`: initial draft (empty target, 4×5×8, equal, one stream "Flujo 1", `revision: null`, nothing touched), raw-text fields kept as typed, `touched` flags, `isDirty`, `toScenarioInput` only when `canSave`.
- [X] T029 [P] [US1] RTL tests `components/business-projections/__tests__/projection-editor-us1.test.tsx`: amounts "—" and no error on untouched empty target; typing `10.000.000` shows `bp-totals-weekly` `$ 2.500.000`, daily `$ 500.000`, hourly `$ 62.500`; days 6 → daily `$ 416.667`, weekly unchanged; hours change only hourly; `10,000,000`, `1.5`, `0` → `bp-target-error` with the exact Spanish messages and amounts "—"; blur reformats a valid value only.
- [X] T030 [P] [US1] Hook test `hooks/__tests__/use-projection-editor.test.ts`: derived breakdown/validation recompute synchronously on each input change and are memoized.
- [ ] T031 [US1] ⛔ BLOCKED-ON-APPROVAL (T006, T007, T008) Browser test `tests/e2e/business-projections/us1-breakdown.spec.ts`: both projects; open `/simular-ingresos/nuevo`, type target, assert totals testids, change days to 6, invalid target shows `bp-target-error`; assert no request to `/api/business-projections` is sent while editing (`page.on('request')`, the calculation is client-only); a fresh context without session opening `/simular-ingresos/nuevo` ends on `/login` (FR-016, client-side redirect, auto-wait); ends with axe scan. No fixed waits.

### Implementation

- [X] T032 [P] [US1] Create `lib/business-projections/draft.ts`: `ProjectionDraft` (raw text + parsed values + `touched` + `revision`), initial draft, field setters, `toScenarioInput`, `isDirty` (T028 passes). Depends on T019, T020, T022.
- [X] T033 [US1] Create `hooks/use-projection-editor.ts`: draft state, derived `computeBreakdown`/`validateDraft` memoized, no network on keystroke (T030 passes). Depends on T021, T022, T032.
- [X] T034 [P] [US1] Create `components/business-projections/target-field.tsx`: label, `bp-target`, `bp-target-error` linked by `aria-describedby`/`aria-invalid`, reformat on blur when valid, invalid left as typed.
- [X] T035 [P] [US1] Create `components/business-projections/calendar-fields.tsx`: `bp-weeks`, `bp-days`, `bp-hours` with inline errors `bp-weeks-error` etc., comma or dot decimals.
- [X] T036 [US1] Create `components/business-projections/projection-editor.tsx` (US1 scope): composes target, calendar and a totals row (`bp-totals-monthly/-weekly/-daily/-hourly`, "—" when not derivable, `$ 2.500.000` format); `aria-live="polite"` region (T029 passes). Depends on T033, T034, T035.
- [X] T037 [US1] Create `app/simular-ingresos/nuevo/page.tsx` rendering the editor with the initial draft. Depends on T036.
- [X] T038 [US1] Edit shared `components/app-sidebar.tsx`: add item "Proyectar Ingresos" after "Simular Tasas" → `/simular-ingresos`, active for `/simular-ingresos` and any subpath (FR-016). Record in the final summary as a shared-file change.
- [X] T039 [US1] Create minimal `app/simular-ingresos/page.tsx` with `bp-new` button → `/simular-ingresos/nuevo` so the sidebar link resolves (extended in US3). Depends on T037.

**Checkpoint**: US1 works standalone with no save (MVP).

---

## Phase 4: User Story 2 — Split across multiple streams (P1)

**Goal**: 1–20 streams, equal or percentage split, per-stream amounts, incomplete-split notice.

**Independent Test**: 10.000.000 with two equal streams → each 5.000.000 / 1.250.000 / 250.000 / 31.250; 3 streams → percentage pre-fills 33,33 / 33,33 / 33,34; 70/20 shows "Reparto incompleto: falta 10 %" (quickstart §4 rows 4–6).

### Tests first

- [X] T040 [P] [US2] RTL tests `components/business-projections/__tests__/streams-table.test.tsx`: add stream names "Flujo 2" when 1 and 3 exist; remove disabled with a single stream; add disabled at 20 with "Máximo 20 flujos"; equal redistribution on add/remove; switching modes per FR-009a; percentage inputs `bp-stream-<i>-pct` only in percentage mode; `bp-split-incomplete` text "falta 10 %" / "sobra 5 %" hidden within 99,99–100,01; invalid/empty percentage hides that row's amounts; `bp-warning-duplicate-names` ("Flujo 1" vs "flujo 1 ") and `bp-warning-zero-pct` do not disable save; rename updates the name everywhere; every stream amount and the totals row asserted with exact values.
- [ ] T041 [US2] ⛔ BLOCKED-ON-APPROVAL (T006, T007, T008) Browser test `tests/e2e/business-projections/us2-streams.spec.ts`: both projects; add a second stream, assert per-stream amounts; switch to percentage with three streams, assert 33,33 / 33,33 / 33,34; set 70/20, assert `bp-split-incomplete`; axe scan.

### Implementation

- [X] T042 [US2] Extend `lib/business-projections/draft.ts` with stream operations (add, remove, rename, set percentage, switch mode) delegating to `split.ts` and `names.ts`; extend `hooks/use-projection-editor.ts` with them. Depends on T023, T033.
- [X] T043 [P] [US2] Create `components/business-projections/split-mode-toggle.tsx`: `bp-split-equal` ("Reparto igual") / `bp-split-percentage` ("Por porcentaje") using `toggle-group`.
- [X] T044 [P] [US2] Create `components/business-projections/stream-row.tsx`: `bp-stream-<i>`, `-name`, `-pct`, `-monthly/-weekly/-daily/-hourly`, `-remove` (disabled when one stream), inline name error (empty / over 60 graphemes).
- [X] T045 [US2] Create `components/business-projections/streams-table.tsx`: rows, totals row, `bp-add-stream`, `bp-split-incomplete` notice, warnings, all inside the `aria-live="polite"` region (T040 passes). Depends on T043, T044.
- [X] T046 [US2] Wire `streams-table` and `split-mode-toggle` into `components/business-projections/projection-editor.tsx`. Depends on T042, T045.

**Checkpoint**: US1 + US2 usable together, still without persistence.

---

## Phase 5: User Story 3 — Save, reopen, duplicate, delete, compare (P2)

**Goal**: persisted scenarios with safe concurrent saves, unsaved-changes warning and 2–4 scenario comparison (desktop + phone).

**Independent Test**: create, save, reload (same inputs and amounts), duplicate, change copy, compare both with differences; two-tab save yields the conflict dialog (quickstart §4 rows 8–11).

### Tests first

- [X] T047 [P] [US3] Unit tests `lib/business-projections/__tests__/compare.test.ts`: reference first then `ids` order, differences on target and totals row only, computed from unrounded values then rounded for display (pesos whole, percent two decimals), reference has `differences: null`, 100 % case (10.000.000 vs 20.000.000 → hourly +62.500, +100 %).
- [X] T048 [P] [US3] Unit tests `lib/business-projections/__tests__/db.test.ts` (`sql` mocked): row mapping (NUMERIC string → hundredths without `parseFloat`, BIGINT → number, JSONB stream numbers → hundredths through `toHundredths`, never `* 100`; `0.29` and `33.33` map to 29 and 3333), update statement distinguishes `saved` vs `current_revision` (200 / 404 / 409), compare query uses `id = ANY(${ids}::uuid[])`, `duplicate` uses `copyName`.
- [X] T049 [P] [US3] Route tests (`sql` mocked, assert full error body `errorCode`/`message`/`errorDetails`, not only status) in `app/api/business-projections/__tests__/route.test.ts` (GET list order, POST 201 with exact `breakdown`, 400 `VALIDATION_ERROR` with `errorDetails.fields[]`, POST with `percentage: 0.29` / calendar `4.33` accepted and `4.335` / `1e-7` / `"4.33"` as string rejected, 503 `TABLE_NOT_FOUND`), `app/api/business-projections/__tests__/id-route.test.ts` (GET 200/404, PUT 200 revision+1 / 400 / 404 / 409 with `currentRevision`, PATCH 200 / 400 / 404 / 409, DELETE 200 `deletedId` / 404), `app/api/business-projections/__tests__/duplicate-route.test.ts` (201 revision 0 name "<nombre> (copia)", 404), `app/api/business-projections/__tests__/compare-route.test.ts` (200, 400 for <2 / >4 / repeated / malformed ids / `ref` not in `ids`, 404 `missingIds`).
- [X] T050 [P] [US3] Persistence tests `tests/integration/business-projections/scenarios.int.test.ts` (real PostgreSQL via `TEST_DATABASE_URL` through the T003 guard; fail, not skip, if missing; rows named `int-<runId>-<test>`, own cleanup): CHECK constraints reject bad rows, 4,33 and 5,5 round-trip exactly (SC-005), two saves from the same revision yield one 200 and one 409, delete then save yields 404, compare returns saved versions only. Depends on T008 for the environment.
- [X] T051 [P] [US3] Hook tests `hooks/__tests__/use-unsaved-changes-guard.test.ts`: `beforeunload` while dirty only, capture-phase click interception for outside links and tab-bar items with re-click on confirm, popstate sentinel, guard disabled before programmatic navigation and on 401.
- [X] T052 [P] [US3] RTL tests `components/business-projections/__tests__/save-flow.test.tsx`: `bp-save` disabled with reasons in `bp-save-blockers` ("Ingresa la meta", "Reparto incompleto", name errors), warnings do not block; 409 opens `bp-conflict-dialog` with `bp-conflict-copy` (name "<nombre local> (copia)") and `bp-conflict-reload` (confirmation "Se descartarán tus cambios"); 404 opens `bp-deleted-dialog` and `bp-deleted-save-new` keeps the name without suffix; 401 writes `sessionStorage['business-projections:unsaved-on-expiry']`; no "Sobrescribir" option exists.
- [X] T053 [P] [US3] RTL tests `components/business-projections/__tests__/scenario-list.test.tsx`: rows, empty state `bp-empty`, rename inline with list revision and name rules, duplicate, delete confirm "¿Eliminar «<nombre>»?", fifth compare checkbox refused with "Puedes comparar hasta 4 escenarios", `bp-compare-go` enabled for 2–4, `bp-expired-notice` once, `bp-migration-needed` on 503.
- [X] T054 [P] [US3] RTL tests `components/business-projections/__tests__/comparison-view.test.tsx`: side-by-side ≥ 768 px, stacked cards < 768 px with reference first labeled "Referencia" (no differences), streams collapsed with `bp-cmp-<id>-streams-toggle`, difference text "+$ 2.500.000 (+100 %)" / "−$ 62.500 (−50 %)", reference selector `bp-reference` changes `ref`, `bp-cmp-missing` on 404.
- [ ] T055 [US3] ⛔ BLOCKED-ON-APPROVAL (T006, T007, T008) Browser tests `tests/e2e/business-projections/us3-scenarios.spec.ts`: both projects; save → reload shows same values; duplicate; delete; two-tab conflict showing `bp-conflict-dialog` and DB unchanged by the second save; unsaved-changes dialog via sidebar click; phone comparison of three scenarios with `document.scrollingElement.scrollWidth <= innerWidth`; axe scan on list, editor and comparison. Data created through the API only.

### Implementation

- [X] T056 [P] [US3] Create `lib/business-projections/compare.ts`: `compareScenarios(saved[], refId)` using `computeBreakdown` and `rational.ts` (T047 passes). Depends on T021.
- [X] T057 [US3] Create `lib/business-projections/db.ts`: list/get/insert/update (the single CTE statement from research R2)/rename/delete/duplicate and row mapping; no composed SQL fragments (T048 passes). Depends on T017, T020, T024.
- [X] T058 [US3] Create `app/api/business-projections/route.ts` (`GET` list, `POST` create; server trims names, applies `validateDraft` rules via Zod). Depends on T022, T057.
- [X] T059 [US3] Create `app/api/business-projections/[id]/route.ts` (`GET`, `PUT` with `expectedRevision`, `PATCH` rename, `DELETE`). Depends on T057.
- [X] T060 [P] [US3] Create `app/api/business-projections/[id]/duplicate/route.ts` (`POST`). Depends on T057.
- [X] T061 [P] [US3] Create `app/api/business-projections/compare/route.ts` (`GET ?ids=&ref=`). Depends on T056, T057.
- [X] T062 [US3] Create `lib/business-projections/api-client.ts`: typed fetch wrappers returning discriminated outcomes (`ok`, `conflict`, `notFound`, `unauthorized`, `validation`, `migrationNeeded`). Depends on T017.
- [X] T063 [P] [US3] Create `hooks/use-unsaved-changes-guard.ts` per research R8 (T051 passes).
- [X] T064 [P] [US3] Create `components/business-projections/save-bar.tsx`: `bp-save`, `bp-save-blockers` in an `aria-live="polite"` region.
- [X] T065 [P] [US3] Create `components/business-projections/conflict-dialogs.tsx`: `bp-unsaved-dialog`, `bp-conflict-dialog`, `bp-deleted-dialog` on Radix `AlertDialog` with the exact Spanish copy of ui.md.
- [X] T066 [US3] Extend `components/business-projections/projection-editor.tsx` with name field (`bp-name`, `bp-name-error`), save flow (`POST` for new, `PUT` with `expectedRevision` for saved, navigate with replace to `/simular-ingresos/<id>` after create), 409/404/401 handling (writes the R9 `sessionStorage` key and disables the guard), `bp-duplicate` (duplicates the **saved** version; while dirty it first asks with `bp-unsaved-dialog`), `bp-delete`, guard wiring (T052 passes). Depends on T046, T062, T063, T064, T065.
- [X] T067 [US3] Create `app/simular-ingresos/[id]/page.tsx`: load a saved scenario into the editor; on 404 show not-found state. Depends on T066.
- [X] T068 [P] [US3] Create `components/business-projections/scenario-list.tsx`: rows `bp-row-<id>`, `bp-compare-<id>`, `bp-compare-go`, menu `bp-rename-<id>`/`bp-duplicate-<id>`/`bp-delete-<id>`, `bp-empty`, `bp-expired-notice`, `bp-migration-needed` (T053 passes). Depends on T062.
- [X] T069 [US3] Replace the stub `app/simular-ingresos/page.tsx` with the list page using `scenario-list.tsx`. Depends on T068.
- [X] T070 [P] [US3] Create `components/business-projections/comparison-view.tsx`: `md:` grid vs stacked cards, `Collapsible` streams, `Select` reference selector, difference cells `bp-cmp-<id>-diff-<period>` (T054 passes). Depends on T062.
- [X] T071 [US3] Create `app/simular-ingresos/comparar/page.tsx` reading `ids` and `ref` from the URL, calling the compare endpoint and rendering `comparison-view.tsx`. Depends on T070.

**Checkpoint**: US1 + US2 + US3 complete; quickstart §4 rows 1–11 pass.

---

## Phase 6: User Story 4 — Per-stream work calendar (P3)

**Goal**: a stream can override days per week and hours per day together; weekly amount and totals row never change.

**Independent Test**: two streams at 50 % of 10.000.000, one with 3 d × 4 h → its daily 416.667 and hourly 104.167; the other keeps 250.000 / 31.250; totals row stays 500.000 / 62.500 (quickstart §4 row 7).

### Tests first

- [X] T072 [P] [US4] RTL tests `components/business-projections/__tests__/stream-calendar.test.tsx`: enabling `bp-stream-<i>-own-calendar` shows `bp-stream-<i>-days` / `-hours` and changes only that row's daily and hourly; switching back restores shared-calendar values; weekly and totals unchanged; invalid own calendar hides only that row's daily and hourly; both values or neither; decimals up to two, ranges 1–7 / 1–24.
- [X] T073 [P] [US4] Route test addition in `app/api/business-projections/__tests__/route.test.ts`: POST with a stream calendar containing `weeksPerMonth` or only one of the two values → 400 `VALIDATION_ERROR` with the field path in `errorDetails.fields`, and a valid per-stream calendar returns the exact stream `breakdown` (1.166.667 / 291.667).
- [ ] T074 [US4] ⛔ BLOCKED-ON-APPROVAL (T006, T007, T008) Browser test `tests/e2e/business-projections/us4-stream-calendar.spec.ts`: both projects; enable own calendar on one stream, assert its daily/hourly and unchanged totals, disable and assert restore; axe scan.

### Implementation

- [X] T075 [US4] Extend `lib/business-projections/draft.ts` and `hooks/use-projection-editor.ts` with the own-calendar switch (both values together, never `weeksPerMonth`); confirm `calculate.ts` and `validate.ts` honor it (fix there only if T072/T073 expose a gap). Depends on T042.
- [X] T076 [US4] Extend `components/business-projections/stream-row.tsx` with the "Calendario propio" switch and its two fields with inline errors (T072 passes). Depends on T044, T075.

**Checkpoint**: all four stories independent and complete.

---

## Phase 7: Polish and cross-cutting

- [X] T077 [P] Add the "Proyectar ingresos" section to `README.md`: copy-paste `.env.local`, `pnpm install`, `pnpm dev`, login `curl`, `POST /api/migrate-business-projections`, and the two sample-scenario `curl`s from quickstart §3 ("Meta conservadora", "Meta agresiva"); sample user = the single password login (Constitution III). No seeder is added.
- [ ] T078 Fix any axe violation reported by the browser layer on list, editor and comparison (desktop and phone) and re-run. ⛔ BLOCKED-ON-APPROVAL (T005–T008); if refused, leave unchecked and report.
- [X] T079 Run `npx tsc --noEmit` and compare with `specs/003-business-income-projections/tsc-baseline.txt`: zero new errors; run `pnpm lint`; fix everything in feature files, leave pre-existing failures untouched. Depends on T076.
- [X] T080 Run `pnpm test:unit` and `pnpm test:integration` (mocked routes) and confirm green; run the persistence suite and e2e when T005–T008 are approved, otherwise report them as red open risks. Depends on T079.
- [X] T081 Walk quickstart §2–§4 (migration, sample `curl`s, concurrency `curl`, scenarios 1–11) against `pnpm dev` and note any mismatch. Do not write under `smoke-tests/`.
- [X] T082 Review `git diff --stat main...HEAD`: list every file outside the feature's own directories (`components/app-sidebar.tsx`, `scripts/check.mjs`, `package.json`, `pnpm-lock.yaml`, `.prettierignore`, `.eslintrc.json`, `jest.config.js`, `jest.integration.config.js`, `tests/shared/test-db-guard.ts` and its test, `.env.example`, `README.md`) with its reason, confirm no dev-only artifacts (no seeders, DB emulators, logs) and that `lib/db.ts`, `components/ui/*`, `context/budget-context.tsx` and layout/providers are untouched. Write the summary and open risks (tsc baseline, pending approvals). Do not commit.

---

## Dependencies and execution order

- **Phase 1** has no dependencies; T002/T003 parallel → T004 → T009. T005 → T006/T007; T008 independent of T005. Approval-gated tasks never block non-gated ones.
- **Phase 2** depends on Phase 1 T004 (scripts) for running tests only; tests T010–T016 first, then T017 → (T018–T020, T023–T026 parallel) → T021/T022 → T027.
- **Phases 3–6** all depend on Phase 2. US1 → US2 (shares editor/draft) → US3 (needs the editor with streams) → US4 (extends stream-row and draft). US1 is the MVP.
- **Phase 7** after the stories you ship.
- Browser tasks (T031, T041, T055, T074, T078) need T005–T008 approved.

## Parallel examples

- Phase 2 tests: T010, T011, T012, T013, T014, T015, T016 together; then T018, T019, T020, T023, T024, T025, T026 together.
- US1: T028, T029, T030 together; T034 and T035 together.
- US3: T047–T054 together; then T060, T061, T063, T064, T065, T068, T070 together once their dependencies exist.

## Implementation strategy

1. MVP: Phase 1 (T001–T004, T009) + Phase 2 + US1 → validate with quickstart rows 1–3.
2. Add US2 → rows 4–6. Add US3 → rows 8–11. Add US4 → row 7.
3. Browser layer and persistence suite follow as soon as the user approves T005/T008; nothing substitutes them.

---

## Phase 8: Convergence

- [X] T083 [US3] Make the scenario-list rename honor the stale-revision rule: in `components/business-projections/scenario-list.tsx`, a `409` on `PATCH` must not silently reload; show a notice for that row offering "Guardar como copia" (create a new scenario from the saved version with the locally typed name passed through `copyName`, via `GET` + `POST /api/business-projections`) and "Recargar" (after the confirmation "Se descartarán tus cambios", reload the list and drop the typed name); a `404` must remove the row **and** show the notice "Este escenario fue eliminado en otro dispositivo". Add RTL cases to `components/business-projections/__tests__/scenario-list.test.tsx` asserting both choices, the confirmation, the exact copy, the requests sent and that no write happens on the conflicting `PATCH` per FR-015a, US3/AC7, plan R2 (partial)
- [X] T084 [P] [US3] Show each stream's daily amount in the comparison: `StreamsList` in `components/business-projections/comparison-view.tsx` lists only monthly, weekly and hourly; add the daily amount ("Diario …", "—" when null) and assert all four per-stream amounts with exact values in `components/business-projections/__tests__/comparison-view.test.tsx` per FR-012, FR-007 (partial)
