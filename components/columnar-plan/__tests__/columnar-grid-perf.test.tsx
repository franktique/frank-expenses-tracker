import { useCallback, useMemo, useState } from 'react';
import { act, render } from '@testing-library/react';
import { ColumnarGrid } from '@/components/columnar-plan/columnar-grid';
import { cellKey } from '@/lib/columnar-plan/cell-key';
import { computePlanTotals } from '@/lib/columnar-plan/calculations';
import { monthRange, toMonthKey } from '@/lib/columnar-plan/months';
import type { ColumnarRow } from '@/types/columnar-plan';

// 60 meses × 80 filas: hasta 9.600 celdas editables en vista dividida.
const MONTHS = monthRange(toMonthKey(2027, 0), 60);
const ROWS: ColumnarRow[] = Array.from({ length: 80 }, (_, i) => ({
  id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
  section: i < 10 ? 'income' : i < 70 ? 'expense' : 'saving',
  name: `Fila ${i}`,
  categoryId: null,
  categoryDeleted: false,
  subgroupId: null,
  displayOrder: i,
  isHidden: false,
}));
const INITIAL = (() => {
  const m = new Map<string, number>();
  for (const r of ROWS)
    for (const mk of MONTHS) {
      m.set(cellKey(r.id, mk, 'debit'), 100_000);
      if (r.section === 'expense') m.set(cellKey(r.id, mk, 'credit'), 50_000);
    }
  return m;
})();

const NO_SUBGROUPS: never[] = [];
const NO_PENDING = new Set<string>();
const onCellChange = jest.fn();
const renderMenu = jest.fn(() => null);
let setCell: (key: string, cents: number) => void;
function Harness() {
  const [cells, setCells] = useState(INITIAL);
  setCell = (key, cents) => setCells((p) => new Map(p).set(key, cents));
  const stableMenu = useCallback(() => renderMenu(), []);
  const totals = useMemo(
    () =>
      computePlanTotals({
        monthKeys: MONTHS,
        rows: ROWS,
        subgroups: [],
        cells,
        initialBalance: 0,
      }),
    [cells]
  );
  return (
    <ColumnarGrid
      monthKeys={MONTHS}
      rows={ROWS}
      subgroups={NO_SUBGROUPS}
      cells={cells}
      totals={totals}
      pendingKeys={NO_PENDING}
      paymentView="split"
      onCellChange={onCellChange}
      renderRowMenu={stableMenu}
    />
  );
}

it('editar una celda en un plan 60×80 tarda < 200 ms (jsdom)', () => {
  render(<Harness />);
  const samples: number[] = [];
  for (let i = 0; i < 5; i++) {
    const start = performance.now();
    act(() =>
      setCell(cellKey(ROWS[20 + i].id, MONTHS[30], 'credit'), 200_000 + i)
    );
    samples.push(performance.now() - start);
  }
  // eslint-disable-next-line no-console
  console.log(
    `columnar 60x80 edit ms: ${samples.map((s) => s.toFixed(1)).join(', ')}`
  );
  const median = [...samples].sort((a, b) => a - b)[2];
  expect(median).toBeLessThan(200);
});

it('editar una celda no re-renderiza las demás filas', () => {
  render(<Harness />);
  renderMenu.mockClear();
  act(() => setCell(cellKey(ROWS[20].id, MONTHS[30], 'credit'), 777_000));
  // Solo la fila editada (y a lo sumo las de totales) vuelve a renderizar.
  expect(renderMenu.mock.calls.length).toBeLessThanOrEqual(3);
});
