# API Contract: Business Income Projections

All routes are private (`middleware.ts`): without a valid session they answer
`401` with header `X-Session-Required` (existing behavior, not part of this
feature). JSON in and out. Types are in
[data-model.md](../data-model.md).

**Error body** (every non-2xx produced by these routes, research R14):

```json
{ "errorCode": "REVISION_CONFLICT", "message": "Este escenario cambió desde que lo abriste", "errorDetails": { "currentRevision": 3 } }
```

| errorCode | Status | message (es) | errorDetails |
|---|---|---|---|
| `VALIDATION_ERROR` | 400 | "Los datos del escenario no son válidos" | `{ "fields": [{ "path": "streams.1.percentage", "code": "RANGE", "message": "Debe estar entre 0 y 100" }] }` |
| `SCENARIO_NOT_FOUND` | 404 | "El escenario no existe o fue eliminado" | `{ "id": "<uuid>" }` (compare: `{ "missingIds": [...] }`) |
| `REVISION_CONFLICT` | 409 | "Este escenario cambió desde que lo abriste" | `{ "currentRevision": <int> }` |
| `TABLE_NOT_FOUND` | 503 | "Falta preparar la base de datos de proyecciones" | `{ "migrationEndpoint": "/api/migrate-business-projections" }` |
| `INTERNAL_ERROR` | 500 | "Error interno del servidor" | `{}` |

`breakdown` in responses is **derived** by `computeBreakdown` from the stored
inputs (research R4) and ignored if sent in a request body.

---

## `GET /api/business-projections`

List saved scenarios, `updated_at DESC`.

**200**
```json
{
  "scenarios": [
    { "id": "…", "name": "Meta conservadora", "targetAmount": 10000000, "streamCount": 2,
      "revision": 0, "createdAt": "2026-12-15T14:00:00.000Z", "updatedAt": "2026-12-15T14:00:00.000Z" }
  ]
}
```

## `POST /api/business-projections`

Create a scenario (also used by "Guardar como copia" and "Guardar como nuevo";
the client sends the final name).

**Body** — `ScenarioInput`:
```json
{
  "name": "Meta agresiva",
  "targetAmount": 20000000,
  "calendar": { "weeksPerMonth": 4, "daysPerWeek": 5, "hoursPerDay": 8 },
  "splitMode": "percentage",
  "streams": [
    { "name": "Consultoría", "percentage": 70, "calendar": { "daysPerWeek": 3, "hoursPerDay": 4 } },
    { "name": "Tienda online", "percentage": 30, "calendar": null }
  ]
}
```
Names are trimmed by the server before storing.

**201** — `Scenario` + `breakdown`:
```json
{
  "id": "…", "revision": 0, "createdAt": "…", "updatedAt": "…",
  "name": "Meta agresiva", "targetAmount": 20000000,
  "calendar": { "weeksPerMonth": 4, "daysPerWeek": 5, "hoursPerDay": 8 },
  "splitMode": "percentage",
  "streams": [ … as sent, trimmed … ],
  "breakdown": {
    "totals":  { "monthly": 20000000, "weekly": 5000000, "daily": 1000000, "hourly": 125000 },
    "streams": [
      { "monthly": 14000000, "weekly": 3500000, "daily": 1166667, "hourly": 291667 },
      { "monthly": 6000000,  "weekly": 1500000, "daily": 300000,  "hourly": 37500 }
    ],
    "split": { "complete": true, "totalPercentage": 100, "gap": 0 }
  }
}
```
(3 500 000 / 3 = 1 166 666,67 → 1 166 667; / 4 = 291 666,67 → 291 667.)

**400** `VALIDATION_ERROR` — same rules as the editor (FR-010a): empty/too-long
names, target out of range or not an integer, calendar out of range or > 2
decimals, percentage invalid, percentages not 100 ± 0,01, `percentage` not null
in equal mode, partial stream calendar, 0 or > 20 streams. Duplicate stream
names and 0 % streams are **accepted**.

## `GET /api/business-projections/[id]`

**200** — `Scenario` + `breakdown`. **404** `SCENARIO_NOT_FOUND`.

## `PUT /api/business-projections/[id]`

Full save of the editor.

**Body** — `ScenarioInput` + `"expectedRevision": <int>`.

**200** — saved `Scenario` (with `revision` = expected + 1) + `breakdown`.
**400** `VALIDATION_ERROR`. **404** `SCENARIO_NOT_FOUND` (deleted elsewhere).
**409** `REVISION_CONFLICT` — nothing written.

## `PATCH /api/business-projections/[id]`

Rename (from the list or the editor header).

**Body** `{ "name": "Nuevo nombre", "expectedRevision": 2 }`

**200** `{ "id", "name", "revision", "updatedAt" }`. **400** (name empty / > 100
graphemes after trim). **404**. **409**.

## `DELETE /api/business-projections/[id]`

**200** `{ "deletedId": "<uuid>" }`. **404** `SCENARIO_NOT_FOUND`.

## `POST /api/business-projections/[id]/duplicate`

Copy of the **saved** version, name `copyName(name)` ("<nombre> (copia)", base
cut by graphemes to fit 100; research R7).

**201** — new `Scenario` (revision 0) + `breakdown`. **404**.

## `GET /api/business-projections/compare?ids=<uuid>,<uuid>[,…]&ref=<uuid>`

Compare 2–4 **saved** scenarios. `ref` defaults to the first id; it must be one
of `ids`. Order of `scenarios` = reference first, then the others in `ids`
order.

**200**
```json
{
  "referenceId": "A",
  "scenarios": [
    { "id": "A", "name": "Meta conservadora", "isReference": true, "updatedAt": "…",
      "targetAmount": 10000000,
      "totals": { "monthly": 10000000, "weekly": 2500000, "daily": 500000, "hourly": 62500 },
      "streams": [ { "name": "Flujo 1", "monthly": 5000000, "weekly": 1250000, "daily": 250000, "hourly": 31250 }, … ],
      "differences": null },
    { "id": "B", "name": "Meta agresiva", "isReference": false, "updatedAt": "…",
      "targetAmount": 20000000,
      "totals": { "monthly": 20000000, "weekly": 5000000, "daily": 1000000, "hourly": 125000 },
      "streams": [ … ],
      "differences": {
        "target":  { "pesos": 10000000, "percent": 100 },
        "monthly": { "pesos": 10000000, "percent": 100 },
        "weekly":  { "pesos": 2500000,  "percent": 100 },
        "daily":   { "pesos": 500000,   "percent": 100 },
        "hourly":  { "pesos": 62500,    "percent": 100 }
      } }
  ]
}
```
Differences are against the reference, on the totals row only (not per
stream), from unrounded values (R3).

**400** `VALIDATION_ERROR` — fewer than 2 or more than 4 ids, repeated ids,
malformed uuid, `ref` not in `ids` (`errorDetails.fields[].path` = `ids` /
`ref`). **404** `SCENARIO_NOT_FOUND` with `errorDetails.missingIds`.

---

## `/api/migrate-business-projections`

| Method | Effect | 200 body |
|---|---|---|
| `GET` | status | `{ "status": "migrated" \| "not_migrated", "tables": [...] }` |
| `POST` | creates table + index if missing (idempotent) | `{ "success": true, "created": true \| false }` |
| `DELETE` | drops the table (blocked in production by `middleware.ts` unless `ALLOW_MIGRATION_ROLLBACK=true`) | `{ "success": true, "dropped": true \| false }` |

Any feature route hitting a missing table answers `503 TABLE_NOT_FOUND`.
