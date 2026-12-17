import { useMemo, useState } from 'react';
import { ColumnarGrid } from '@/components/columnar-plan/columnar-grid';
import { computePlanTotals } from '@/lib/columnar-plan/calculations';
import { cellKey } from '@/lib/columnar-plan/cell-key';
import { monthRange, toMonthKey } from '@/lib/columnar-plan/months';
import type { ColumnarRow } from '@/types/columnar-plan';

export const INCOME = '11111111-1111-4111-8111-111111111111';
export const EXPENSE = '22222222-2222-4222-8222-222222222222';
export const SAVING = '33333333-3333-4333-8333-333333333333';

export const START = toMonthKey(2027, 0);
export const MONTHS = monthRange(START, 12);
export const MARCH = toMonthKey(2027, 2);

export const ROWS: ColumnarRow[] = [
  {
    id: INCOME,
    section: 'income',
    name: 'Salario',
    categoryId: null,
    categoryDeleted: false,
    subgroupId: null,
    displayOrder: 0,
    isHidden: false,
  },
  {
    id: EXPENSE,
    section: 'expense',
    name: 'Arriendo',
    categoryId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    categoryDeleted: false,
    subgroupId: null,
    displayOrder: 0,
    isHidden: false,
  },
  {
    id: SAVING,
    section: 'saving',
    name: 'Fondo de emergencia',
    categoryId: null,
    categoryDeleted: false,
    subgroupId: null,
    displayOrder: 0,
    isHidden: false,
  },
];

/**
 * Escenario base: 10M / 6M / 1M cada mes (en centavos), todo en Débito. Las
 * claves de `overrides` usan `cellKey`.
 */
export function scenarioCells(overrides: Record<string, number> = {}) {
  const cells = new Map<string, number>();
  for (const mk of MONTHS) {
    cells.set(cellKey(INCOME, mk, 'debit'), 10_000_000 * 100);
    cells.set(cellKey(EXPENSE, mk, 'debit'), 6_000_000 * 100);
    cells.set(cellKey(SAVING, mk, 'debit'), 1_000_000 * 100);
  }
  for (const [k, v] of Object.entries(overrides)) cells.set(k, v);
  return cells;
}

export function totalsFor(cells: Map<string, number>, initialBalance = 0) {
  return computePlanTotals({
    monthKeys: MONTHS,
    rows: ROWS,
    subgroups: [],
    cells,
    initialBalance,
  });
}

/** Grilla con estado local, como la usa la página. */
export function GridHarness({
  initial,
  pendingKeys,
}: {
  initial: Map<string, number>;
  pendingKeys?: ReadonlySet<string>;
}) {
  const [cells, setCells] = useState(initial);
  const totals = useMemo(() => totalsFor(cells), [cells]);
  return (
    <ColumnarGrid
      monthKeys={MONTHS}
      rows={ROWS}
      subgroups={[]}
      cells={cells}
      totals={totals}
      pendingKeys={pendingKeys ?? new Set()}
      onCellChange={(rowId, monthKey, paymentType, cents) =>
        setCells((prev) =>
          new Map(prev).set(cellKey(rowId, monthKey, paymentType), cents)
        )
      }
    />
  );
}
