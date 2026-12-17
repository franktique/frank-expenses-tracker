import { act, fireEvent, render } from '@testing-library/react';
import { useMemo, useRef, useState } from 'react';
import { ColumnarGrid } from '@/components/columnar-plan/columnar-grid';
import { computePlanTotals } from '@/lib/columnar-plan/calculations';
import { cellKey } from '@/lib/columnar-plan/cell-key';
import type { FillPlan } from '@/lib/columnar-plan/fill-actions';
import { monthRange } from '@/lib/columnar-plan/months';
import { EXPENSE, INCOME, ROWS, START, scenarioCells } from './fixtures';

const PESOS_80K = 80_000 * 100;
const MONTHS_24 = monthRange(START, 24);

/** Grilla con estado local y un paso de deshacer por relleno. */
function Harness({
  initial,
  onApplyFill,
  collapsedYears,
}: {
  initial: Map<string, number>;
  onApplyFill: (plan: FillPlan) => void;
  collapsedYears?: number[];
}) {
  const [cells, setCells] = useState(initial);
  const history = useRef<Map<string, number>[]>([]);
  const totals = useMemo(
    () =>
      computePlanTotals({
        monthKeys: MONTHS_24,
        rows: ROWS,
        subgroups: [],
        cells,
        initialBalance: 0,
      }),
    [cells]
  );
  return (
    <ColumnarGrid
      monthKeys={MONTHS_24}
      rows={ROWS}
      subgroups={[]}
      cells={cells}
      totals={totals}
      pendingKeys={new Set()}
      viewState={collapsedYears ? { collapsedYears } : undefined}
      onCellChange={jest.fn()}
      onApplyFill={(plan) => {
        onApplyFill(plan);
        history.current.push(cells);
        setCells((prev) => {
          const next = new Map(prev);
          for (const c of plan.changes) {
            next.set(cellKey(c.rowId, c.monthKey, c.paymentType), c.after);
          }
          return next;
        });
      }}
      onUndo={() => {
        const previous = history.current.pop();
        if (previous) setCells(previous);
      }}
    />
  );
}

function setup(initial: Map<string, number>, collapsedYears?: number[]) {
  const onApplyFill = jest.fn();
  const utils = render(
    <Harness
      initial={initial}
      onApplyFill={onApplyFill}
      collapsedYears={collapsedYears}
    />
  );
  const cell = (row: string, mk: number, slot = 'debit') =>
    utils.container.querySelector<HTMLElement>(
      `[data-cell="${row}:${mk}:${slot}"]`
    )!;
  const focusCell = (el: HTMLElement) => act(() => el.focus());
  const text = (row: string, mk: number, slot = 'credit') =>
    cell(row, mk, slot)?.textContent ?? '';
  return { ...utils, cell, focusCell, text, onApplyFill };
}

const creditJan = () =>
  new Map([[cellKey(EXPENSE, START, 'credit'), PESOS_80K]]);

const lastMonth = MONTHS_24[MONTHS_24.length - 1];

describe('Relleno por teclado hasta el último mes', () => {
  it.each([
    ['Ctrl', { ctrlKey: true }],
    ['⌘', { metaKey: true }],
  ])('%s + Shift + → rellena la subcolumna hasta el último mes', (_n, mod) => {
    const { cell, focusCell, onApplyFill, getByTestId } = setup(creditJan());
    focusCell(cell(EXPENSE, START, 'credit'));
    fireEvent.keyDown(cell(EXPENSE, START, 'credit'), {
      key: 'ArrowRight',
      shiftKey: true,
      ...mod,
    });
    expect(onApplyFill).toHaveBeenCalledTimes(1);
    const plan: FillPlan = onApplyFill.mock.calls[0][0];
    expect(plan.targetMonthKeys).toEqual(MONTHS_24.slice(1));
    expect(plan.collapsedChanged).toBe(0);
    expect(plan.changes).toEqual(
      MONTHS_24.slice(1).map((monthKey) => ({
        rowId: EXPENSE,
        monthKey,
        paymentType: 'credit',
        before: 0,
        after: PESOS_80K,
      }))
    );
    expect(plan.changes[plan.changes.length - 1].monthKey).toBe(lastMonth);
    expect(getByTestId('action-result')).toHaveTextContent(
      '23 celdas rellenadas'
    );
  });

  it('gana a la extensión del rango con Shift + →', () => {
    const { cell, focusCell, container } = setup(creditJan());
    focusCell(cell(EXPENSE, START, 'credit'));
    fireEvent.keyDown(cell(EXPENSE, START, 'credit'), {
      key: 'ArrowRight',
      shiftKey: true,
      ctrlKey: true,
    });
    // Una extensión de rango marcaría celdas como seleccionadas.
    expect(container.querySelectorAll('[data-selected="true"]')).toHaveLength(
      0
    );
  });

  it('no hace nada mientras se edita una celda', () => {
    const { cell, focusCell, onApplyFill, getByLabelText } = setup(creditJan());
    focusCell(cell(EXPENSE, START, 'credit'));
    fireEvent.keyDown(cell(EXPENSE, START, 'credit'), { key: 'Enter' });
    fireEvent.keyDown(getByLabelText('Monto'), {
      key: 'ArrowRight',
      shiftKey: true,
      ctrlKey: true,
    });
    expect(onApplyFill).not.toHaveBeenCalled();
  });

  it('un solo Ctrl+Z restaura todas las celdas rellenadas', () => {
    const { cell, focusCell, text, onApplyFill } = setup(creditJan());
    focusCell(cell(EXPENSE, START, 'credit'));
    fireEvent.keyDown(cell(EXPENSE, START, 'credit'), {
      key: 'ArrowRight',
      shiftKey: true,
      ctrlKey: true,
    });
    expect(onApplyFill).toHaveBeenCalledTimes(1);
    expect(text(EXPENSE, lastMonth)).toBe(text(EXPENSE, START));
    expect(text(EXPENSE, lastMonth)).not.toBe('');

    fireEvent.keyDown(cell(EXPENSE, START, 'credit'), {
      key: 'z',
      ctrlKey: true,
    });
    for (const mk of MONTHS_24.slice(1)) expect(text(EXPENSE, mk)).toBe('');
    expect(text(EXPENSE, START)).not.toBe('');
  });

  it('el aviso suma las celdas de años colapsados', () => {
    const { cell, focusCell, getByTestId } = setup(creditJan(), [2028]);
    focusCell(cell(EXPENSE, START, 'credit'));
    fireEvent.keyDown(cell(EXPENSE, START, 'credit'), {
      key: 'ArrowRight',
      shiftKey: true,
      ctrlKey: true,
    });
    expect(getByTestId('action-result')).toHaveTextContent(
      '23 celdas rellenadas · 12 en años colapsados'
    );
  });

  it('un relleno sin cambios no muestra aviso ni crea paso de deshacer', () => {
    const initial = scenarioCells();
    for (const mk of MONTHS_24) {
      initial.set(cellKey(INCOME, mk, 'debit'), 10_000_000 * 100);
    }
    const { cell, focusCell, onApplyFill, queryByTestId } = setup(initial);
    focusCell(cell(INCOME, START));
    fireEvent.keyDown(cell(INCOME, START), {
      key: 'ArrowRight',
      shiftKey: true,
      metaKey: true,
    });
    expect(onApplyFill).not.toHaveBeenCalled();
    expect(queryByTestId('action-result')).toBeNull();
  });
});
