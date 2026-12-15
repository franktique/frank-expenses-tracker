# Research: Business Income Projections (what-if)

**Feature**: `specs/003-business-income-projections/` | **Date**: 2026-12-15

Each entry: **Decision**, **Rationale**, **Alternatives considered**. Every
"NEEDS CLARIFICATION" of the Technical Context is resolved here; none remain.

---

## R1. Storage shape: one row per scenario, streams as JSONB

**Decision**: A single table `business_projection_scenarios`. Scenario-level
inputs are typed columns with `CHECK` constraints; the streams are a `JSONB`
array column (`streams`, 1–20 elements). Only **inputs** are stored; no amount
is ever persisted (see R4).

**Rationale**:
- `sql` from `lib/db.ts` is the Neon **HTTP** client wrapped by
  `createSafeClient()`. Each tagged-template call is a separate HTTP request, so
  `sql\`BEGIN\`` … `sql\`COMMIT\`` (used in some migration routes) gives no real
  transaction, and the wrapper does not expose Neon's `sql.transaction()`.
  Changing `lib/db.ts` is out of bounds for a feature (CLAUDE.md, shared file).
- A save replaces target, calendar, split mode and every stream at once. With
  streams inside the row, a save is **one `UPDATE` statement**: atomic, and it
  carries the concurrency check of R2 in its `WHERE`.
- Streams are never queried on their own, are capped at 20, and are always
  read and written with their scenario. Nothing joins on them.

**Alternatives considered**:
- *Child table `business_projection_streams`*: needs delete+insert of streams
  plus the scenario update. Doable atomically only with a data-modifying CTE
  chain (`WITH upd AS (UPDATE … RETURNING), del AS (DELETE …), ins AS (INSERT …
  SELECT FROM jsonb_to_recordset(…))`), which is harder to read and test for no
  gain. Rejected.
- *Whole scenario as one JSONB document*: loses the column `CHECK`s that let the
  database back up the server validation for target and calendar. Rejected.

## R2. Concurrency control: `revision` + conditional single-statement update

**Decision**: Column `revision INTEGER NOT NULL DEFAULT 0`. Every write that
changes a scenario (full save `PUT`, rename `PATCH`) sends `expectedRevision`.
The route runs one statement:

```sql
WITH current AS (
  SELECT revision FROM business_projection_scenarios WHERE id = ${id}
), updated AS (
  UPDATE business_projection_scenarios
     SET …, revision = revision + 1, updated_at = now()
   WHERE id = ${id} AND revision = ${expectedRevision}
  RETURNING *
)
SELECT (SELECT row_to_json(updated) FROM updated) AS saved,
       (SELECT revision FROM current)             AS current_revision
```

- `saved` not null → `200` with the new row (new `revision`).
- `saved` null and `current_revision` null → `404 SCENARIO_NOT_FOUND` (deleted
  elsewhere).
- `saved` null and `current_revision` not null → `409 REVISION_CONFLICT` with
  `errorDetails.currentRevision`. Nothing is written.

Under PostgreSQL's READ COMMITTED, a concurrent `UPDATE` that waits on the row
lock re-evaluates `revision = expected` against the committed row, so of two
saves opened from the same revision exactly one wins and the other gets 409.

Client behavior (FR-015a):
- **409** → dialog "Este escenario cambió desde que lo abriste" with
  **"Guardar como copia"** (`POST /api/business-projections` with the local
  draft and name `copyName(localName)`, R7) and **"Recargar"** (confirmation
  "Se descartarán tus cambios", then `GET` the saved version and reset the
  editor). No "Sobrescribir".
- **404 on save** → dialog "Este escenario fue eliminado en otro dispositivo"
  with **"Guardar como nuevo"** (`POST` with the local draft, local name, no
  suffix).
- **Rename from the list** sends the `revision` the list was loaded with, so a
  rename against a stale list is rejected the same way (409 → list offers
  "Recargar lista"; 404 → item removed with a notice).
- `DELETE` carries no revision: deleting is confirmed by the user and the spec
  sets no conflict rule for it.

**Rationale**: matches the precedent of `columnar_plans.revision` in this repo,
but **rejects** instead of last-writer-wins (columnar only flags `conflict`),
because the spec forbids silent overwrites.

**Alternatives considered**: `updated_at` as version (timestamp equality across
JSON round-trips is brittle; rejected); `If-Match`/ETag headers (same semantics,
but the body field is easier to test with mocked `sql` and with curl in smoke;
rejected); row locking (`SELECT … FOR UPDATE`) — needs a transaction, see R1.

## R3. Exact arithmetic and rounding

**Decision**: Inputs are converted to **integers in hundredths** (percentages,
weeks, days, hours; e.g. 33,33 % → 3333, 4,33 → 433); the target is an integer
of pesos. Every amount is an exact rational `{ num, den }` of `BigInt`s:

```
streamMonthly = target × share          share = pct/10000 or 1/n (equal split)
weekly        = monthly ÷ weeksPerMonth
daily         = weekly  ÷ daysPerWeek   (stream's own days if it has a calendar)
hourly        = daily   ÷ hoursPerDay   (stream's own hours if it has a calendar)
```

Rounding happens **only at display / response**: half-up to whole pesos,
`floor((2·num + den) / (2·den))` for non-negative values. Comparison
differences are computed on the unrounded rationals; pesos are rounded half
away from zero (symmetric for negative differences) and percentages to two
decimals the same way. Percentage difference = `(s − ref) / ref × 100`; the
reference target is always > 0, so it is defined.

`tsconfig.json` targets ES6, where `BigInt` literals (`10n`) do not compile;
the code uses `BigInt(10)` calls (allowed by `lib: esnext`). Node 18+ and every
supported browser have `BigInt`.

**Rationale**: `1e12 × 10000 × 100³` exceeds `Number.MAX_SAFE_INTEGER`; floats
would make SC-004 ("within 1 peso", ".5 rounds up") depend on binary error, e.g.
31 250,5 rendering as 31 250. Exact rationals make every test value derivable by
hand.

**Alternatives considered**: `Number` with an epsilon (non-deterministic at the
.5 boundary; rejected); a decimal library (new dependency, needs approval, not
needed; rejected); cents as integers like `lib/columnar-plan/money.ts` (still
overflows after three divisions by hundredths; rejected).

## R4. One shared calculation function

**Decision**: `computeBreakdown(draft)` in
`lib/business-projections/calculate.ts` is the **only** place that derives
amounts. It accepts a *draft* (every input nullable/possibly invalid, already
parsed by R6) and returns, for the totals row and each stream, `monthly`,
`weekly`, `daily`, `hourly` as rounded pesos or `null` when they cannot be
derived, plus the split status (`complete`, `totalPercentage`, `gap`). Its
users:

1. the editor, on every keystroke (FR-004, SC-002);
2. `GET /api/business-projections/[id]` and save responses, which attach a
   read-only `breakdown` computed from the stored inputs (smoke tests can check
   amounts with curl + jq);
3. `compareScenarios(saved[], referenceId)` in `lib/business-projections/compare.ts`,
   used by `GET /api/business-projections/compare`, which calls
   `computeBreakdown` per scenario and subtracts the rationals.

Null rules (FR-008, FR-009b, FR-013, US1-4): empty/invalid target → every amount
`null` (UI shows "—"); invalid weeks → weekly/daily/hourly `null`; invalid
shared days → daily/hourly `null` for totals and for streams without their own
calendar; invalid shared hours → hourly `null` likewise; a stream with invalid
percentage → whole row `null`; a stream with invalid own calendar → its
daily/hourly `null`. Totals use the shared calendar always (FR-008).

**Rationale**: the clarify handoff asked to store only inputs and compute in a
single shared function; the server never trusts or stores client amounts, and
reopening a scenario (SC-005) recomputes the same numbers by construction.

**Alternatives considered**: storing computed amounts (risk of drift when rules
change; rejected); separate client and server calculators (two sources of truth;
rejected).

## R5. Shared validation, client and server

**Decision**: `validateDraft(draft)` in `lib/business-projections/validate.ts`
returns `{ fieldErrors, warnings, blockingReasons, canSave }`. Field errors are
keyed by path (`target`, `calendar.weeksPerMonth`, `streams.2.percentage`,
`streams.2.calendar.hoursPerDay`, `name`, …) with Spanish messages from
`BUSINESS_PROJECTION_MESSAGES` in `types/business-projections.ts`. Warnings
(`DUPLICATE_STREAM_NAME`, `ZERO_PERCENT_STREAM`) never block. Blocking reasons
include `TARGET_REQUIRED` ("Ingresa la meta"), any field error, and
`SPLIT_INCOMPLETE` (total outside 9999–10001 hundredths).

The server's Zod schema `ScenarioInputSchema` (in `types/`) checks the JSON
shape and types, then `superRefine`s with the same `validateDraft`, so the
server rejects exactly what the UI blocks (FR-010a): `400 VALIDATION_ERROR`
with `errorDetails.fields: [{ path, code, message }]`.

JSON numbers are converted to hundredths with `String(value)` passed through
the same `parseDecimal` (R6), never with `x * 100` (`0.29 * 100` is
`28.999999999999996` in floating point): exponent notation, `NaN`, `Infinity`
and negatives fail its pattern (`-0` stringifies to `"0"` and counts as 0:
valid as a percentage, a `RANGE` error in the calendar), and 4.335 fails with `TOO_MANY_DECIMALS`
instead of being rounded (the `NUMERIC(p,2)` column would round silently, so
this check is the only guard). The target must be a `number` with
`Number.isSafeInteger` in 1…1 000 000 000 000; it is not passed through
`parseTarget`, where `"1.000"` means one thousand. Strings where the schema
expects numbers are rejected by Zod.

Rules (from spec): target integer 1…1 000 000 000 000; weeks 1–5, days 1–7,
hours 1–24 inclusive, ≤ 2 decimals (more is an error, never rounded); stream
percentage 0–100, ≤ 2 decimals, required only in percentage mode and must be
`null` in equal mode; own calendar = both `daysPerWeek` and `hoursPerDay` or
`null`; 1–20 streams; scenario name 1–100 graphemes, stream name 1–60 graphemes
after trim.

**Alternatives considered**: Zod-only rules duplicated in the UI (two copies of
the rules; rejected); server-only validation (no instant inline errors; rejected).

## R6. Colombian number input

**Decision**: `lib/business-projections/number-format.ts`:
- `parseTarget(text)`: strip `$` and spaces; accept `^\d+$` or
  `^\d{1,3}(\.\d{3})+$`; anything else (comma, `1.5`, `10.000.00`,
  `10,000,000`) → error `TARGET_FORMAT`, never reinterpreted. Then range check.
- `parseDecimal(text)`: one optional `,` or `.` as decimal mark, no thousands,
  `^\d+([.,]\d+)?$`; more than two decimals → `TOO_MANY_DECIMALS`. Returns
  hundredths.
- `formatPesos(n)` → `Intl.NumberFormat('es-CO', { maximumFractionDigits: 0 })`
  shown with a "$" prefix; `formatDecimal(h)` → es-CO with 0–2 fraction digits
  (4,33 · 5,5 · 50).
- Fields reformat **on blur only when valid**; invalid text stays as typed. An
  untouched empty target shows "—" in every amount and no inline error.

**Rationale**: FR-014/FR-014a; `es-CO` matches the existing COP formatters in
the repo.

## R7. Names: trimming, grapheme length, copy names, "Flujo N"

**Decision**: `lib/business-projections/names.ts`:
- `graphemeLength(s)` with `Intl.Segmenter('es', { granularity: 'grapheme' })`
  (Node 18+, all evergreen browsers), used by client and server so "characters
  the user sees" are counted the same everywhere.
- `copyName(name)` = `"<base> (copia)"`; if over 100 graphemes the base is cut
  by graphemes and the suffix kept whole; `"X (copia)"` → `"X (copia) (copia)"`.
  No numbering, no uniqueness check (duplicates allowed). Used by the server
  duplicate route and by the client "Guardar como copia" (local name).
- `nextStreamName(existing)` = `"Flujo N"`, smallest N ≥ 1 not used (compared
  after trim, case-insensitive).
- `isDuplicateStreamName` compares `trim().toLocaleLowerCase('es')`.

The DB backs this up with `char_length(btrim(name)) BETWEEN 1 AND 400` (a
generous code-point cap, since one grapheme can be several code points).

**Alternatives considered**: reuse `lib/columnar-plan/names.ts`
`proposeCopyName` — it numbers copies `(copia 2)` and enforces uniqueness,
which the spec rejects; and it counts UTF-16 units. Rejected; not modified.

## R8. Unsaved-changes warning (FR-015) without touching shared providers

**Decision**: hook `hooks/use-unsaved-changes-guard.ts`, active while the
editor is dirty (draft ≠ last loaded/saved snapshot):
1. `beforeunload` for reload/close of the browser tab;
2. a **capture-phase `click` listener on `document`** that intercepts clicks on
   anything that navigates away from the editor — `a[href]` outside the editor
   root (sidebar, links) and the in-app tab bar items — prevents them, opens an
   `AlertDialog` "Tienes cambios sin guardar. ¿Salir sin guardar?"; on confirm
   the guard is disabled and the original element is clicked again;
3. browser Back/Forward: a sentinel `history.pushState` while dirty; `popstate`
   re-pushes and asks the same question.

The guard is disabled before programmatic navigations the editor itself starts
(after a successful save, "Recargar", and on a 401, R9).

**Rationale**: the App Router has no route-change blocking, and the in-app tab
bar (`components/tabs/tab-context.tsx`) navigates with `router.push`. Adding a
guard API to `TabProvider` would change a shared provider; the capture listener
reaches the same clicks from inside the feature.

**Alternatives considered**: a navigation-guard registry in `TabProvider`
(shared provider change; rejected unless the capture approach proves
insufficient in the browser tests, in which case the change is listed in the
final summary); autosave (contradicts the explicit save + concurrency flow;
rejected).

## R9. Session expired while saving

**Decision**: the global `installSessionGuard()` already redirects to `/login`
on `401` + `SESSION_REQUIRED_HEADER`. Before awaiting a save, the editor marks
the attempt; if the response is 401 it disables the unsaved-changes guard (so
`beforeunload` does not block the redirect) and writes
`sessionStorage['business-projections:unsaved-on-expiry'] = <scenario name>`.
After logging in, the next visit to `/simular-ingresos` shows the notice "Tu
último cambio en «<nombre>» no se guardó porque la sesión terminó" and clears
the key.

**Rationale**: the spec edge case asks that the user is sent to login *and* told
the change was not saved; the redirect is a full page load, so the message must
survive it. No change to the login flow or the session guard.

## R10. Comparison layout and reference

**Decision**: `/simular-ingresos/comparar?ids=a,b,c&ref=a`. The page calls
`GET /api/business-projections/compare` (saved versions only). Tailwind `md:`
(768 px) is the breakpoint: below it, one card per scenario stacked vertically,
reference first and labeled "Referencia", others with target and totals-row
amounts plus difference in pesos and %; streams inside a Radix `Collapsible`
(already in `components/ui/`), collapsed by default; `overflow-x` never needed
(cards are full width, numbers wrap). From `md` up, a side-by-side grid of 2–4
columns. The reference selector is a `Select` visible at every width; changing
it updates `ref` in the URL and recomputes on the server. Selection happens in
the list (checkboxes, max 4: the 5th shows "Puedes comparar hasta 4
escenarios"; "Comparar" enabled from 2).

## R11. Routes, naming, navigation

**Decision**:
- Pages (Spanish URLs like the sibling simulators): `/simular-ingresos` (list),
  `/simular-ingresos/nuevo` (new projection), `/simular-ingresos/[id]` (edit
  saved), `/simular-ingresos/comparar`.
- API (English): `/api/business-projections`, `/[id]`, `/[id]/duplicate`,
  `/compare`; migration `/api/migrate-business-projections` (`GET` status,
  `POST` create, `DELETE` rollback — blocked in production by `middleware.ts`).
- Sidebar entry "Proyectar Ingresos" after "Simular Tasas" in
  `components/app-sidebar.tsx`, with an `isActive` prefix rule. **Shared file
  change**, required by FR-016 (reachable from main navigation); listed in the
  final summary.
- Auth: every `/api/*` route is already private via `middleware.ts`; pages are
  behind the app's auth gate. No `user_id` column (single-user app, like every
  other table).

## R12. Test strategy, the `check` command and per-worker data

**Decision** (Constitution I, II, V):

| Layer | Location | Runner | Script |
|---|---|---|---|
| Unit (pure logic, hooks, components with RTL) | `lib/business-projections/__tests__/`, `components/business-projections/__tests__/`, `hooks/__tests__/` | Jest (existing config) | `test:unit` |
| Integration, routes (`sql` mocked, per CLAUDE.md) | `app/api/business-projections/**/__tests__/`, `app/api/migrate-business-projections/__tests__/` | Jest | `test:integration` |
| Integration, persistence (real PostgreSQL) | `tests/integration/business-projections/` | Jest, separate config | `test:integration` |
| Browser (desktop 1280×800 and phone 390×844, axe a11y scan) | `tests/e2e/business-projections/` | Playwright | `test:e2e` |

`check` runs, in order: `check:lint` (ESLint + `prettier --check`, ignoring
`smoke-tests/` and `specs/`), `check:types` (`tsc --noEmit`), `test:unit`,
`test:integration`, `build`, `test:e2e`. It runs **every** part even after one
fails (`scripts/check.mjs`, Node built-ins only): the repo already has
pre-existing lint and type errors that may not be narrowed (Principle V), so
stopping at the first failure would never run the test layers. It prints a
per-part summary, marks `test:e2e` as not run (failed) when `build` failed, and
exits non-zero if any part failed. Within a part made of two commands
(`next lint` + `prettier --check`; mocked routes + persistence suite) each
command runs separately, so one failing never hides the other. `pnpm test` keeps running every Jest
test that needs no database (unit + mocked routes), so the CLAUDE.md rule holds.

- **Test database isolation**: one pure guard, `tests/shared/test-db-guard.ts`
  (unit-tested), compares normalized host (Neon endpoint without `-pooler`) and
  database name. The persistence suite runs from a root
  `jest.integration.config.js` built with `next/jest` (node env,
  `maxWorkers: 1`). Its `globalSetup` runs in Jest's parent process, where
  neither `setupFiles` nor `moduleNameMapper` applies, so it only loads
  `.env.local`, runs the guard and sets `DATABASE_URL_NEW = TEST_DATABASE_URL`
  for the workers it spawns; it never imports app code or touches the database.
  In each worker `setupFiles` repeats that before `lib/db` is imported, and a
  `setupFilesAfterEnv` `beforeAll` calls the migration route's `POST` and purges
  `int-%` rows older than 1 hour; the
  Playwright `webServer` (`next start -p 3100`, `reuseExistingServer: false`)
  gets `DATABASE_URL_NEW`, `SESSION_SECRET` and `FRANK_PWD` in its `env`; the
  Playwright config loads `.env.local` itself and calls the same guard. Both
  fail when `TEST_DATABASE_URL` is missing or names the same database (host +
  database name) as the real `DATABASE_URL_NEW`. The e2e global setup migrates
  the test branch through the API (it logs in first: `/api/migrate-*` needs a
  session) and removes leftover `e2e-` rows whose `updatedAt` is older than 1
  hour (same age rule as `int-%`, so concurrent runs are spared).
- **Persistence tests** run the route handlers against a dedicated Neon test
  branch given by `TEST_DATABASE_URL` (the migration route creates the table).
  They prove what mocks cannot: the `CHECK`s, JSONB round-trip with decimals
  (SC-005), and that two saves from the same revision yield one 200 and one 409
  (R2). Each test creates its own scenarios named `int-<runId>-…` and deletes
  them afterwards, so tests never share rows. Missing `TEST_DATABASE_URL`
  makes them **fail**, not skip (Principle V; reported as open risk if the
  environment lacks it).
- **Browser tests**: Playwright `fullyParallel`, several workers, one app server
  (`webServer`: `pnpm build && pnpm start` against the test branch). Each worker
  logs in through `/api/auth/login`, creates its data **through the API** with
  names prefixed `e2e-w<workerIndex>-<runId>`, asserts only on its own rows, and
  deletes them in `afterAll`. `GET /api/business-projections` returns every
  scenario, so list and order assertions are limited to the worker's prefixed
  rows; the empty state (`bp-empty`) and `bp-migration-needed` are covered only
  by RTL. The prefix is this feature's reading of "each process uses its own
  data" and is recorded as a deviation in the plan. No fixed waits (Playwright auto-waiting
  locators/`expect.poll`), no real clock (`page.clock` fixed when dates are
  shown). One test per user story main flow, in both viewport projects, each
  ending with an axe scan that must report no violations.
- **Determinism**: unit tests derive expected values by hand from the exact
  formulas (R3); no `Date.now()`; no test order dependency.

**Dependencies pending approval** (Constitution: no new dependencies without
prior approval; scripts for `check` are pre-approved): `@playwright/test` and
`@axe-core/playwright` as **devDependencies**. The browser layer cannot exist
without them. They are not added until the user approves; if refused, the
browser layer stays red and is reported as an open risk (Principle V) — it is
**not** replaced by jsdom tests.

**Pre-existing type errors**: CLAUDE.md notes `tsc --noEmit` already fails
elsewhere in the repo. `check:types` is not narrowed to hide that (Principle V);
the first task records the baseline count, the feature must add zero errors,
and the remaining red is reported as an open risk.

**Alternatives considered**: per-worker database schemas (the Neon HTTP driver
in `lib/db.ts` gives no per-connection `search_path`, and `lib/db.ts` is shared;
rejected in favor of per-worker data namespaces); mocking the API in the
browser (`page.route`) — would not exercise persistence or concurrency;
rejected; a local PostgreSQL/Neon proxy in Docker (CLAUDE.md forbids shipping
local DB emulators; rejected).

## R13. README start-up and sample data without a seeder

**Decision** (Constitution III, IV): the README gets a "Proyectar ingresos"
section with copy-paste commands: set `.env.local`, `pnpm install`, `pnpm dev`,
log in with `curl` (password from `FRANK_PWD`; locally `123`), `POST
/api/migrate-business-projections`, then two `curl -X POST
/api/business-projections` calls that create the sample scenarios "Meta
conservadora" (10.000.000, 4×5×8, two equal streams) and "Meta agresiva"
(20.000.000, 70/30 split, one stream with 3 days × 4 h). The smoke bot
(Dum-E) uses exactly these steps.

**Rationale**: the constitution requires sample data from a clean copy;
CLAUDE.md forbids committing scenario seeders. Documented API calls satisfy
both and exercise the real endpoints.

## R14. Error body shape

**Decision**: feature routes answer errors as
`{ errorCode, message, errorDetails }` (`errorDetails` always present, `{}`
when empty), via a small helper in `lib/business-projections/api-errors.ts`.
Codes: `VALIDATION_ERROR` 400, `SCENARIO_NOT_FOUND` 404, `REVISION_CONFLICT`
409, `TABLE_NOT_FOUND` 503 (with `errorDetails.migrationEndpoint`),
`INTERNAL_ERROR` 500.

**Rationale**: the user's testing rules require asserting `errorCode`,
`message` and `errorDetails`; a uniform body makes that possible for every
route.

## R15. Scope check against the request (Constitution VI)

The request names: a monthly money target; its breakdown into weeks, days and
hours; a section that divides it among multiple streams and recalculates
weekly, daily and hourly per stream; what-if scenario planning for businesses.
All are built (US1–US4). The request names no technology (no AI, no bot) and no
quality attribute (robust, scalable, secure), so no extra technology or quality
test is owed beyond the spec.

**Recortes**: none. Nothing the request asks for is left out.
