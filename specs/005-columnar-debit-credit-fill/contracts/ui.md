# UI Contract changes: Debit/Credit, actuals preload, fill handle

Delta over `specs/001-simulacion-columnar/contracts/ui.md`. UI copy in
Spanish; selectors are what RTL tests (and, once approved, Playwright) use.

## Toolbar

```text
[nombre] [Saldo inicial …] [⚠ Saldo negativo desde …]
[Agregar mes anterior] [Agregar mes] [Agregar año] [Precargar…] [Comparar con real ☐]
[ Débito/Crédito | Solo total ]  [Atajos de teclado]  [Deshacer] [Rehacer] [Exportar Excel] [● Guardado]
```

| Element | Selector | Behaviour |
|---|---|---|
| Toggle | `data-testid="payment-view-toggle"`, items `aria-label="Débito/Crédito"` / `"Solo total"`, `aria-pressed` | saves `viewState.paymentView`; no undo step; restored on load; default "Débito/Crédito" |
| Shortcuts help | button "Atajos de teclado" → popover `data-testid="keyboard-shortcuts-help"` | lists the keyboard table below |

## Grid — "Débito/Crédito" view (`paymentView = 'split'`)

```text
┌──────────────────┬──── ene 2027 ────┬ … ┬────── Total 2027 ───────┬──────── Total ────────┬─────── Promedio ──────┐
│ Concepto         │ Débito │ Crédito │   │ Débito │ Crédito │ Total │ Débito │ Crédito│Total │ Débito │Crédito│Total │
│ ▾ Ingresos       │    subtotal      │   │         total            │        total          │       promedio        │
│    Salario  ⋯    │   celda única    │   │         total            │                       │                       │
│ ▾ Gastos         │ subt.D │ subt.C  │   │  D   │   C    │   T      │ …                     │ …                     │
│      Arriendo ⋯  │ celda  │ celda   │   │  D   │   C    │   T      │ …                     │ …                     │
│ ▾ Ahorros        │    subtotal      │   │         total            │                       │                       │
├══════════════════╪══════════════════╪═══╪══════════════════════════╪═══════════════════════╪═══════════════════════┤
│ Neto del mes     │  (ingresos − débito − ahorros)                  …                                               │
```

- Header row 3 under each month: "Débito", "Crédito" (`data-subcol-header="<mk>:debit|credit"`).
- Non-split rows (Ingresos, Ahorros, their section rows, footer rows): one
  `td colSpan=2` per month; in year/Total/Promedio groups one `td colSpan=3`.
- Expense rows, subgroup rows and "Gastos": two cells per month and three per
  year/Total/Promedio group (read-only, not focusable, never paste targets).
- Tooltip and `aria-label` of a split cell: "Débito X · Crédito Y · Total Z",
  followed by the comparison text when "Comparar con real" is on.

## Grid — "Solo total" view (`paymentView = 'total'`)

- One column per month and one per year/Total/Promedio, as before this feature.
- Expense-row month cells show debit + credit, are focusable
  (`data-cell="<rowId>:<mk>:total"`, `aria-readonly="true"`), and are
  read-only: typing or Supr does nothing; tooltip "Cambia a Débito/Crédito
  para editar". Income/Saving cells stay editable.

## Selectors (new or changed)

| Selector | Meaning |
|---|---|
| `data-cell="<rowId>:<monthKey>:<debit\|credit\|total>"` | focusable cell (changed: third segment) |
| `aria-readonly="true"` | focusable read-only cell (total slot of an expense row) |
| `data-col-month="<monthKey>"` | on every `td/th` of a month (both subcolumns): drop-target resolution |
| `data-col-year="<year>"` + `data-subcol="debit\|credit\|total"` | year-total cells: drop → last plan month of that year |
| `data-col-summary="total\|average"` | Total / Promedio cells: drop → last plan month |
| `data-year-total="<id>:<year>"`, `data-row-total="<id>"`, `data-row-average="<id>"` | unchanged for the total; split rows add `…:debit` / `…:credit` ids (e.g. `data-row-total="<rowId>:credit"`) |
| `data-aggregate="expense:debit"` etc. + `data-month` | split aggregate month cells |
| `data-month-select="<monthKey>"` | header button "Seleccionar <mes>" |
| `data-month-selected="true"` | cells of the selected month column |
| `data-testid="fill-handle"` | the handle (desktop ≥ 768 px only) |
| `data-fill-target="true"` | cells inside the preview range during a drag |
| `data-testid="fill-tooltip"` (`role="status"`) | "Hasta: <mes abreviado> <año>" |
| `data-testid="action-result"` (`role="status"`) | result bar for paste and fill (was `paste-result`, kept as alias) |
| `data-compare="<rowId>:<mk>:<slot>"` | comparison block inside a cell (Real presupuesto / Real gastado / Dif.) |

## Keyboard (desktop) — additions

| Keys | Effect |
|---|---|
| ← / → | next/previous **position** (Débito ↔ Crédito ↔ next month); on non-split rows jumps month to month |
| ↑ / ↓ | same position index in the neighbour row |
| Ctrl+Shift+→ (⌘+Shift+→ on macOS) | fill the current selection (cell, range or month) to the last plan month; takes priority over Shift+→ |
| Esc (during a fill drag) | cancels the drag, no change |
| Esc (with a month selected) | clears the month selection |
| Enter / Space on "Seleccionar <mes>" | selects the whole month |

All 001 keys stay. In "Solo total", typing / Supr / Enter on an expense total
cell do nothing.

## Fill handle

1. A cell or range is focused → handle at the bottom-right corner of the
   selection; a month is selected → handle at the bottom of that column.
2. Drag right → preview `data-fill-target` on target cells (only the source
   slot, or both for a month / total source) and tooltip "Hasta: abr 2027".
3. Release → one undo step "Rellenar con tirador"; action result
   "N celdas rellenadas" + " · M en años colapsados" when M > 0.
4. Release on the same or an earlier month, or nothing changes → no step, no
   save, no message.
5. Esc / pointercancel → preview removed, no change.

Not rendered below 768 px or for touch pointers.

## Preload dialog

- "Tipo de fuente" options, in order: "Presupuesto de un periodo",
  "Gastos reales de un periodo", "Simulación", "Otro mes del mismo plan".
- Preview table columns for expense items: Origen · Destino · Débito ·
  Crédito; incomes: one amount.
- Modes keep their labels: "Reemplazar todo" / "Solo celdas vacías" (the
  latter evaluated per subcolumn).
- Replace warning: "N celdas con valor quedarán en 0" (N from the same changes
  that will be applied).
- Empty source: "No hay valores que aplicar".
- `data-testid="preload-source-type"` on the select;
  `data-preload-amount="<key>:debit|credit"` on preview amounts.

## Messages

- "N celdas rellenadas" · "M en años colapsados"
- "Hasta: <mes> <año>"
- "Cambia a Débito/Crédito para editar"
- "N celdas pegadas, M omitidas" (unchanged; now counts discarded credit/total positions)
