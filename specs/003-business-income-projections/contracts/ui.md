# UI Contract: Proyectar Ingresos

User-facing copy is Spanish; `data-testid`s are the stable hooks for browser
tests and must not change without updating `tests/e2e/`. Breakpoint: `md`
(768 px). Amounts: `$ 2.500.000` (es-CO, no decimals); unavailable amount: "—".

## Navigation

- Sidebar item **"Proyectar Ingresos"** after "Simular Tasas" →
  `/simular-ingresos`; active for `/simular-ingresos` and any subpath.

## `/simular-ingresos` — scenario list

| Element | testid | Behavior |
|---|---|---|
| "Nueva proyección" button | `bp-new` | → `/simular-ingresos/nuevo` |
| Row per scenario | `bp-row-<id>` | name, target, number of streams, "Actualizado <fecha>"; click name → `/simular-ingresos/<id>` |
| Compare checkbox | `bp-compare-<id>` | max 4; selecting a 5th is refused with toast "Puedes comparar hasta 4 escenarios" |
| "Comparar (n)" button | `bp-compare-go` | enabled for 2–4 → `/simular-ingresos/comparar?ids=…` (selection order; first = reference) |
| Row menu: Renombrar / Duplicar / Eliminar | `bp-rename-<id>`, `bp-duplicate-<id>`, `bp-delete-<id>` | rename inline (same name rules; sends list `revision`); duplicate → new row "<nombre> (copia)"; delete asks "¿Eliminar «<nombre>»?" |
| Empty state | `bp-empty` | "Aún no tienes escenarios guardados" + "Nueva proyección" |
| Session-expiry notice | `bp-expired-notice` | shown once after re-login (research R9) |
| Migration missing | `bp-migration-needed` | on 503 `TABLE_NOT_FOUND`: "Falta preparar la base de datos" |

## `/simular-ingresos/nuevo` and `/simular-ingresos/[id]` — editor

Initial state of `nuevo` (FR-005): empty target, calendar 4 × 5 × 8, "Reparto
igual", one stream "Flujo 1", every amount "—", no errors.

| Element | testid | Behavior |
|---|---|---|
| Scenario name | `bp-name` | required on save; error inline `bp-name-error` |
| Monthly target | `bp-target` | Colombian format (R6); error `bp-target-error`; reformats on blur when valid |
| Weeks / days / hours | `bp-weeks`, `bp-days`, `bp-hours` | comma or dot decimal, ≤ 2; errors `bp-weeks-error` … |
| Split mode toggle | `bp-split-equal`, `bp-split-percentage` | "Reparto igual" / "Por porcentaje" (FR-009a transitions) |
| Stream row *i* (0-based) | `bp-stream-<i>` | name `bp-stream-<i>-name`, percentage `bp-stream-<i>-pct` (percentage mode only), amounts `bp-stream-<i>-monthly`/`-weekly`/`-daily`/`-hourly` |
| Own calendar switch | `bp-stream-<i>-own-calendar` | "Calendario propio"; shows `bp-stream-<i>-days`, `bp-stream-<i>-hours` |
| Remove stream | `bp-stream-<i>-remove` | disabled when only one stream |
| Add stream | `bp-add-stream` | "Agregar flujo"; name "Flujo N" (smallest free N); disabled at 20 with "Máximo 20 flujos" |
| Totals row | `bp-totals-monthly`/`-weekly`/`-daily`/`-hourly` | target ÷ shared calendar, always |
| Split notice | `bp-split-incomplete` | "Reparto incompleto: falta 10 %" / "sobra 5 %"; hidden within 99,99–100,01 |
| Warnings | `bp-warning-duplicate-names`, `bp-warning-zero-pct` | non-blocking |
| Save button | `bp-save` | "Guardar"; disabled while `!canSave`, with reasons listed in `bp-save-blockers` (e.g. "Ingresa la meta", "Reparto incompleto") |
| Duplicate (saved only) | `bp-duplicate` | copies the **saved** version and navigates to it; with unsaved changes it first shows `bp-unsaved-dialog` |
| Delete (saved only) | `bp-delete` | confirm, then back to list |
| Unsaved-changes dialog | `bp-unsaved-dialog` | "Tienes cambios sin guardar. ¿Salir sin guardar?" — "Salir sin guardar" / "Seguir editando" |
| Conflict dialog (409) | `bp-conflict-dialog` | "Este escenario cambió desde que lo abriste." — `bp-conflict-copy` "Guardar como copia", `bp-conflict-reload` "Recargar" (→ confirm "Se descartarán tus cambios") |
| Deleted dialog (404 on save) | `bp-deleted-dialog` | "Este escenario fue eliminado en otro dispositivo." — `bp-deleted-save-new` "Guardar como nuevo" |

Saving `nuevo` successfully navigates (replace) to `/simular-ingresos/<id>`.

## `/simular-ingresos/comparar?ids=…&ref=…`

| Element | testid | Behavior |
|---|---|---|
| Reference selector | `bp-reference` | visible at every width; changes `ref` |
| Scenario column/card | `bp-cmp-<id>` | name, target, totals monthly/weekly/daily/hourly |
| Reference label | `bp-cmp-<id>-reference` | "Referencia" (reference only; no differences) |
| Difference cells | `bp-cmp-<id>-diff-<period>` (`target`, `monthly`, `weekly`, `daily`, `hourly`) | "+$ 2.500.000 (+100 %)" / "−$ 62.500 (−50 %)" |
| Streams | `bp-cmp-<id>-streams` | own streams of that scenario; below 768 px collapsed (`Collapsible`), toggle `bp-cmp-<id>-streams-toggle` |
| Layout | — | < 768 px: stacked cards, reference first, no horizontal scroll (`document.scrollingElement.scrollWidth <= innerWidth`); ≥ 768 px: side by side |
| Missing scenario | `bp-cmp-missing` | on 404: "Uno de los escenarios ya no existe" + back to list |

## Accessibility

Every input has a visible `<Label>`; inline errors are linked with
`aria-describedby` and `aria-invalid`; the split notice and save blockers are in
an `aria-live="polite"` region; dialogs use Radix `AlertDialog` (focus trap).
Axe must report zero violations on list, editor and comparison, desktop and
phone.
