# Data Model: Columnar plan with Debit/Credit, actuals preload and fill handle

Extends `specs/001-simulacion-columnar/data-model.md`. Only what changes is
listed. Amounts: integer cents on the client, decimal strings in the API,
`NUMERIC(15,2)` in the database (unchanged).

## 1. Database

### `columnar_plan_cells` (changed)

| Column | Type | Notes |
|---|---|---|
| `row_id` | `UUID NOT NULL` → `columnar_plan_rows(id) ON DELETE CASCADE` | unchanged |
| `month_key` | `INTEGER NOT NULL` | unchanged (`year*12 + month0`) |
| **`payment_type`** | `VARCHAR(6) NOT NULL DEFAULT 'debit'`, `CHECK (payment_type IN ('debit','credit'))` | **new**; existing rows get `'debit'` |
| `amount` | `NUMERIC(15,2) NOT NULL CHECK (amount > 0 AND amount <= 999999999999)` | unchanged; sparse (0 = no row) |

**Primary key**: `(row_id, month_key, payment_type)` (was `(row_id, month_key)`).

**Invariant (application-enforced)**: a `credit` row exists only when the
referenced row has `section = 'expense'`. `PUT …/cells` drops credit changes
for other sections and counts them as `skipped` (research D2).

### Migration `POST /api/migrate-columnar-payment-split` (idempotent)

```text
1. ALTER TABLE columnar_plan_cells
     ADD COLUMN IF NOT EXISTS payment_type VARCHAR(6) NOT NULL DEFAULT 'debit';
2. DO $$ add CHECK constraint columnar_plan_cells_payment_type_check if missing $$;
3. DO $$ if PK columns ≠ {row_id, month_key, payment_type}:
        ALTER TABLE … DROP CONSTRAINT <current pk>;
        ALTER TABLE … ADD CONSTRAINT columnar_plan_cells_pkey
          PRIMARY KEY (row_id, month_key, payment_type) $$;
4. SELECT payment_type, COUNT(*) … GROUP BY payment_type  -- reported
```

Precondition: `migrate-columnar-plans` already ran (else `500` with the
Postgres "relation does not exist" message, as other migrations do).

### Rollback `scripts/rollback-columnar-payment-split.sql`

```text
1. UPDATE debit cells: amount = LEAST(amount + credit.amount, 999999999999)
   where a credit cell exists for the same (row_id, month_key).
2. UPDATE credit-only cells SET payment_type = 'debit'.
3. DELETE remaining credit cells.
4. DROP PK; DROP COLUMN payment_type; ADD PRIMARY KEY (row_id, month_key).
```

Totals per row/month are preserved; Net/Saldo change (credit becomes debit).

### Read-only sources (unchanged tables)

| Table | Columns read | Bucket |
|---|---|---|
| `budgets` | `period_id, category_id, payment_method, expected_amount` | `credit` → Crédito; anything else (cash, debit, NULL, unknown) → Débito |
| `expenses` | `period_id, category_id, payment_method, amount, pending, destination_fund_id` | same bucket; excludes `pending = true` and `destination_fund_id IS NOT NULL` |
| `incomes` | `period_id, description, amount` | single value (Débito storage) |
| `simulation_budgets` | `efectivo_amount, ahorro_efectivo_amount, credito_amount, ahorro_credito_amount` | Débito = efectivo − ahorro_efectivo; Crédito = credito − ahorro_credito; each clamped at 0 |

## 2. Types (`types/columnar-plan.ts`)

```ts
export const PAYMENT_TYPES = ['debit', 'credit'] as const;
export type PaymentType = (typeof PAYMENT_TYPES)[number];
export type PaymentView = 'split' | 'total';

export interface ColumnarCell {          // changed
  rowId: string;
  monthKey: MonthKey;
  paymentType: PaymentType;              // new
  amount: string;
}

export interface ColumnarViewState {     // changed
  collapsedSections?: PlanSection[];
  collapsedSubgroupIds?: string[];
  collapsedYears?: number[];
  compareWithActual?: boolean;
  paymentView?: PaymentView;             // new; absent ⇒ 'split'
}

// Zod
paymentTypeSchema = z.enum(PAYMENT_TYPES);
cellChangeSchema = z.object({
  rowId: uuid, monthKey: monthKeySchema,
  paymentType: paymentTypeSchema.default('debit'),   // new
  amount: cellAmountSchema,
});
viewStateSchema += { paymentView: z.enum(['split','total']).optional() };
preloadSourceQuerySchema.type = z.enum(['simulation','period','period_actuals']);
```

`paymentType` defaults to `'debit'` in requests only so a tab opened before the
deploy still saves into Debit; responses always include it.

## 3. Client-side model (`lib/columnar-plan/`)

### `cell-key.ts` (new, pure)

| Export | Meaning |
|---|---|
| `type CellSlot = PaymentType \| 'total'` | storage slot or read-only total position |
| `cellKey(rowId, monthKey, paymentType)` | `"<rowId>:<monthKey>:<paymentType>"` — the **only** key builder (cells map, autosave queue, pending/error sets, comparison map) |
| `domCellId(rowId, monthKey, slot)` | `data-cell` value, same format, also accepts `total` |
| `parseCellKey(key)` | `{ rowId, monthKey, slot } \| null` |
| `isSplitRow(row)` | `row.section === 'expense'` |

### `CellChangeRecord` (`undo-stack.ts`, changed)

```ts
{ rowId; monthKey; paymentType; before: number; after: number }
```

`UndoApply.apply` items gain `paymentType`. `pruneUndoStack` unchanged in
logic (row + month range).

### `grid-positions.ts` (new, pure)

```ts
interface GridPosition { monthKey: MonthKey; slot: CellSlot }
buildPositions(visibleMonthKeys, paymentView): GridPosition[]
resolveCell(row, position, paymentView): {
  rowId; monthKey; slot: CellSlot;
  storage: PaymentType[];     // slots written by an action on this cell
  editable: boolean;          // typing / Delete / paste allowed
  domSlot: CellSlot;          // which DOM cell it lands on (non-split rows: 'debit')
}
stepHorizontal(row, posIndex, delta, positions, paymentView): number | null
```

Truth table: research D5.

### `PlanTotals` (`calculations.ts`, extended)

| Field | Content |
|---|---|
| `bySection.expense` | total debit + credit (unchanged meaning: section total) |
| `expenseByPayment` | **new** `{ debit: ByMonth; credit: ByMonth }` |
| `bySubgroup[id]` | total (unchanged) |
| `bySubgroupByPayment[id]` | **new** `{ debit; credit }` |
| `net[mk]` | `income − expenseByPayment.debit − saving` (**changed**) |
| `yearTotals` / `rowTotal` / `rowAverage` | plain id = total; new ids `"<id>:debit"`, `"<id>:credit"` for expense rows, `subgroup:<id>` and `expense` |

### Fill handle (`fill-actions.ts`, new exports)

```ts
type FillSource =
  | { kind: 'range'; rowIds: string[]; positions: GridPosition[] }
  | { kind: 'month'; monthKey: MonthKey };

type DropTarget =
  | { kind: 'month'; monthKey: MonthKey }
  | { kind: 'year'; year: number }          // any of its 3 subcolumns
  | { kind: 'summary' };                    // Total / Promedio

interface FillPlan {
  changes: CellChangeRecord[];
  targetMonthKeys: MonthKey[];
  collapsedChanged: number;                 // changes in collapsed years
}
```

Row actions gain `slots: PaymentType[]` (D7).

### Preload (`preload-mapping.ts`, changed)

```ts
interface SlotAmounts { debit: number; credit: number }   // cents
PreloadSource.categories[]: { categoryId; categoryName; amounts: SlotAmounts }
PreloadSourceResponse.categories[]: { categoryId; categoryName; debit: string; credit: string }
PreloadPreviewItem: { …; amounts: SlotAmounts }           // incomes: credit always 0
countCellsToZero(changes): number                          // replaces countUnmatchedRows in the UI
```

### Comparison (`compare.ts`, changed)

```ts
ActualsResponse.months[].categories[]:
  { categoryId; budgetDebit; budgetCredit; spentDebit; spentCredit }  // decimal strings
ColumnarComparison.byCell: Map<cellKey(row, mk, slot), ActualCell>   // slot: debit|credit|total
```

### Export (`export-model.ts`, changed)

```ts
type ExportColumn = {
  kind: 'month' | 'year' | 'total' | 'average';
  monthKey?: MonthKey; year?: number;
  slot: 'debit' | 'credit' | 'total';
  label: string;            // "ene 2027 Débito", "Total 2027 Total", "Promedio Crédito"
};
ExportRow = { kind; label; values: (bigint | null)[] }   // aligned with columns; total/average fields removed
```

## 4. State transitions

| Event | Cells | Undo | Autosave |
|---|---|---|---|
| Edit Débito/Crédito cell | 1 slot | 1 step | 1 queued key |
| Toggle Débito/Crédito ↔ Solo total | none | none | `PATCH viewState` (debounced) |
| Paste block | per resolved slot | 1 step | N keys |
| Row action (Rellenar / Copiar / Incremento) | source slot(s) | 1 step | N keys |
| Duplicar / Vaciar mes | both slots, all rows | 1 step | N keys |
| Fill handle / Ctrl+Shift+→ | per D8 | 1 step if `changes > 0`, else none | N keys, none if 0 |
| Fill drag cancelled (Esc / pointercancel) | none | none | none |
| Preload (any source) | per slot | 1 step | one `PUT …/cells` with `createRows` |
