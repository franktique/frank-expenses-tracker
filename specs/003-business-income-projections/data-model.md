# Data Model: Business Income Projections

**Feature**: `specs/003-business-income-projections/` | **Date**: 2026-12-15

Only **inputs** are stored. Every amount (monthly, weekly, daily, hourly,
differences) is derived by `computeBreakdown` / `compareScenarios`
(research R4) and never persisted.

## Table `business_projection_scenarios`

Created by `POST /api/migrate-business-projections`
(`scripts/create-business-projections-migration.sql`); dropped by
`DELETE /api/migrate-business-projections`
(`scripts/rollback-business-projections.sql`).

| Column | Type | Null | Default | Constraint / notes |
|---|---|---|---|---|
| `id` | `UUID` | no | `gen_random_uuid()` | PK |
| `name` | `TEXT` | no | | `CHECK (char_length(btrim(name)) BETWEEN 1 AND 400)`; app enforces 1–100 graphemes after trim (R7). Not unique. |
| `target_amount` | `BIGINT` | no | | `CHECK (target_amount BETWEEN 1 AND 1000000000000)` — whole pesos |
| `weeks_per_month` | `NUMERIC(3,2)` | no | `4` | `CHECK (weeks_per_month BETWEEN 1 AND 5)` |
| `days_per_week` | `NUMERIC(3,2)` | no | `5` | `CHECK (days_per_week BETWEEN 1 AND 7)` |
| `hours_per_day` | `NUMERIC(4,2)` | no | `8` | `CHECK (hours_per_day BETWEEN 1 AND 24)` |
| `split_mode` | `TEXT` | no | `'equal'` | `CHECK (split_mode IN ('equal','percentage'))` |
| `streams` | `JSONB` | no | | `CHECK (jsonb_typeof(streams) = 'array' AND jsonb_array_length(streams) BETWEEN 1 AND 20)`; element shape below |
| `revision` | `INTEGER` | no | `0` | +1 on every successful `PUT`/`PATCH` (R2) |
| `created_at` | `TIMESTAMPTZ` | no | `now()` | |
| `updated_at` | `TIMESTAMPTZ` | no | `now()` | set to `now()` on every update |

Index: `idx_business_projection_scenarios_updated_at (updated_at DESC)` for the
list order.

`NUMERIC(p,2)` keeps exactly two decimals, so a saved 4,33 or 5,5 reopens as
4,33 / 5,5 (SC-005). Neon returns `NUMERIC` and `BIGINT` as strings; the row
mapper converts `NUMERIC` to hundredths with string arithmetic (no
`parseFloat`) and `BIGINT` with `Number()` (≤ 1e12 < 2^53). Numbers inside the
`streams` JSONB come back as JS numbers and go through `toHundredths`
(`String(value)` → `parseDecimal`, research R5), never `× 100`.

### `streams` element (JSON)

```json
{
  "name": "Consultoría",
  "percentage": 70,
  "calendar": { "daysPerWeek": 3, "hoursPerDay": 4 }
}
```

| Field | Type | Rule |
|---|---|---|
| `name` | string | trimmed, 1–60 graphemes |
| `percentage` | number \| null | `null` when `split_mode = 'equal'`; 0–100 with ≤ 2 decimals when `'percentage'` |
| `calendar` | object \| null | `null` = uses the scenario calendar; otherwise **both** `daysPerWeek` (1–7) and `hoursPerDay` (1–24), ≤ 2 decimals each. Never `weeksPerMonth` (FR-009). |

Array order is the display order.

## Domain types (`types/business-projections.ts`)

```ts
type SplitMode = 'equal' | 'percentage';

interface StreamCalendar { daysPerWeek: number; hoursPerDay: number }

interface IncomeStream {
  name: string;
  percentage: number | null;
  calendar: StreamCalendar | null;
}

interface WorkCalendar {
  weeksPerMonth: number; daysPerWeek: number; hoursPerDay: number;
}

interface ScenarioInput {          // what the API accepts and stores
  name: string;
  targetAmount: number;            // integer pesos
  calendar: WorkCalendar;
  splitMode: SplitMode;
  streams: IncomeStream[];         // 1..20
}

interface Scenario extends ScenarioInput {
  id: string; revision: number; createdAt: string; updatedAt: string;
}

interface ScenarioSummary {        // list item
  id: string; name: string; targetAmount: number; streamCount: number;
  revision: number; createdAt: string; updatedAt: string;
}

interface PeriodAmounts {          // rounded pesos, null = not derivable
  monthly: number | null; weekly: number | null;
  daily: number | null;   hourly: number | null;
}

interface Breakdown {              // derived, never stored
  totals: PeriodAmounts;
  streams: PeriodAmounts[];        // same order as input streams
  split: { complete: boolean; totalPercentage: number | null; gap: number | null };
}
```

Editor-only draft type: `ProjectionDraft` holds the **raw text** of every field
plus parsed hundredths/nulls, `touched` flags and the loaded `revision`
(`null` for a new projection). `toScenarioInput(draft)` produces the API body
once `validateDraft(draft).canSave` is true.

Constants (`BUSINESS_PROJECTION_LIMITS`): `TARGET_MAX = 1_000_000_000_000`,
`STREAMS_MAX = 20`, `STREAMS_MIN = 1`, `SCENARIO_NAME_MAX = 100`,
`STREAM_NAME_MAX = 60`, `COMPARE_MIN = 2`, `COMPARE_MAX = 4`,
`PERCENT_TOLERANCE_HUNDREDTHS = 1` (100 % ± 0,01 %), `DEFAULT_CALENDAR =
{ weeksPerMonth: 4, daysPerWeek: 5, hoursPerDay: 8 }`.

## Relationships

- Scenario 1 — 1..20 Income Stream (embedded, cascade by construction).
- Scenario 1 — 1 Work Calendar (columns); Stream 0..1 own calendar (days +
  hours only).
- No relation to periods, budgets, funds, incomes or expenses (spec
  Assumptions).

## Validation rules (shared, `validateDraft`, research R5)

| Field | Valid | Error code → message (es) |
|---|---|---|
| target | empty & untouched → no error, blocks save | `TARGET_REQUIRED` → "Ingresa la meta" |
| target | `^\d+$` or `^\d{1,3}(\.\d{3})+$` after removing `$`/spaces | `TARGET_FORMAT` → "Escribe la meta en pesos, sin centavos (ej. 10.000.000)" |
| target | 1 … 1.000.000.000.000 | `TARGET_RANGE` → "La meta debe ser mayor que 0 y como máximo 1.000.000.000.000" |
| weeks / days / hours | number, ≤ 2 decimals, inclusive range 1–5 / 1–7 / 1–24 | `DECIMAL_FORMAT`, `TOO_MANY_DECIMALS` ("Usa máximo dos decimales"), `RANGE` ("Debe estar entre {min} y {max}") |
| stream percentage | 0–100, ≤ 2 decimals, required in percentage mode | `PERCENT_REQUIRED`, `TOO_MANY_DECIMALS`, `RANGE` |
| stream own calendar | both values valid | same as calendar |
| scenario name | 1–100 graphemes after trim | `NAME_REQUIRED` ("Escribe un nombre"), `NAME_TOO_LONG` ("Máximo {max} caracteres") |
| stream name | 1–60 graphemes after trim | same |
| streams | 1–20 | `STREAMS_MAX` ("Máximo 20 flujos") — add button disabled |
| split total | 9999–10001 hundredths | `SPLIT_INCOMPLETE` → "Reparto incompleto: falta X %" / "sobra X %" (blocks save, not a field error) |

Warnings (never block): `DUPLICATE_STREAM_NAME` (trim + case-insensitive),
`ZERO_PERCENT_STREAM`.

## State transitions

### Split mode (FR-009a)

```
equal ──switch──▶ percentage   pre-fill floor(10000/n)/100 each, last = remainder
                                 (3 streams → 33,33 / 33,33 / 33,34)
percentage ──add stream──▶ percentage   new stream 0 %, total flagged incomplete
percentage ──switch──▶ equal   all percentages discarded (set to null)
equal ──add/remove──▶ equal    shares are 1/n automatically
```

### Scenario lifecycle

```
(new draft, revision null) ──Guardar──▶ saved r0
saved rN ──edit──▶ dirty ──Guardar (expected rN)──▶ saved rN+1
                         └─ 409 ──▶ conflict dialog ─┬─ Guardar como copia ──▶ new scenario r0 ("<local> (copia)")
                                                    └─ Recargar (confirm) ──▶ saved rM (server state)
                         └─ 404 ──▶ deleted dialog ── Guardar como nuevo ──▶ new scenario r0 ("<local>")
saved rN ──Duplicar──▶ new scenario r0 ("<name> (copia)")
saved rN ──Renombrar (list, expected rN)──▶ rN+1 | 409 | 404
saved ──Eliminar (confirm)──▶ gone
```
