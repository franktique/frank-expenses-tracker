import { fireEvent, render, within } from '@testing-library/react';
import { ColumnarGrid } from '@/components/columnar-plan/columnar-grid';
import { ColumnarToolbar } from '@/components/columnar-plan/columnar-toolbar';
import type { ColumnarComparison } from '@/lib/columnar-plan/compare';
import {
  EXPENSE,
  INCOME,
  MONTHS,
  ROWS,
  scenarioCells,
  totalsFor,
} from './fixtures';

const JAN = MONTHS[0];
const FEB = MONTHS[1];

const comparison: ColumnarComparison = {
  byRowMonth: new Map([
    [
      `${EXPENSE}:${JAN}`,
      { budget: 5_500_000 * 100, spent: 5_200_000 * 100, diff: 500_000 * 100 },
    ],
  ]),
  incomeByMonth: new Map([[JAN, 9_800_000 * 100]]),
};

function renderGrid(comp: ColumnarComparison | null) {
  const cells = scenarioCells();
  return render(
    <ColumnarGrid
      monthKeys={MONTHS}
      rows={ROWS}
      subgroups={[]}
      cells={cells}
      totals={totalsFor(cells)}
      pendingKeys={new Set()}
      onCellChange={jest.fn()}
      comparison={comp}
    />
  );
}

describe('US6: comparar con real', () => {
  it('muestra simulado + presupuesto real + gasto real + diferencia (solo lectura)', () => {
    const { container } = renderGrid(comparison);
    const td = container.querySelector(
      `[data-cell="${EXPENSE}:${JAN}"]`
    ) as HTMLElement;
    expect(td.textContent).toContain('6.000.000'); // simulado
    const actual = within(td).getByTestId('actual-block');
    expect(within(actual).getByTestId('actual-budget').textContent).toContain(
      '5.500.000'
    );
    const spent = within(actual).getByTestId('actual-spent');
    expect(spent.textContent).toContain('5.200.000');
    expect(spent.getAttribute('title')).toBe(
      'Excluye pendientes y transferencias entre fondos'
    );
    const diff = within(actual).getByTestId('actual-diff');
    expect(diff.textContent).toContain('500.000');
    expect(diff.getAttribute('data-diff')).toBe('positive');
    // solo lectura: sin inputs dentro del bloque
    expect(actual.querySelector('input')).toBeNull();
  });

  it('mes sin periodo: solo el simulado', () => {
    const { container } = renderGrid(comparison);
    const td = container.querySelector(
      `[data-cell="${EXPENSE}:${FEB}"]`
    ) as HTMLElement;
    expect(td.textContent).toContain('6.000.000');
    expect(within(td).queryByTestId('actual-block')).toBeNull();
    expect(container.querySelector(`[data-actual-income="${FEB}"]`)).toBeNull();
  });

  it('la fila de total de Ingresos muestra el ingreso real frente al simulado', () => {
    const { container } = renderGrid(comparison);
    const cell = container.querySelector(
      `[data-aggregate="income"][data-month="${JAN}"]`
    ) as HTMLElement;
    expect(cell.textContent).toContain('10.000.000');
    const real = cell.querySelector(`[data-actual-income="${JAN}"]`);
    expect(real?.textContent).toContain('9.800.000');
  });

  it('las filas de ingreso y ahorro no muestran bloque real', () => {
    const { container } = renderGrid(comparison);
    const td = container.querySelector(
      `[data-cell="${INCOME}:${JAN}"]`
    ) as HTMLElement;
    expect(within(td).queryByTestId('actual-block')).toBeNull();
  });

  it('sin comparación (apagado) no se muestra nada', () => {
    const { container } = renderGrid(null);
    expect(container.querySelector('[data-testid="actual-block"]')).toBeNull();
    expect(container.querySelector('[data-actual-income]')).toBeNull();
  });
});

describe('Casilla "Comparar con real"', () => {
  const base = {
    name: 'Plan',
    initialBalanceCents: 0,
    startMonthKey: JAN,
    monthCount: 12,
    firstNegativeMonthKey: null,
    saveStatus: 'saved' as const,
    onSetInitialBalance: jest.fn(),
    onAddMonth: jest.fn(),
    onPrependMonth: jest.fn(),
    onAddYear: jest.fn(),
    onDeleteMonth: jest.fn(),
    onJumpToMonth: jest.fn(),
  };

  it('refleja el estado y notifica el cambio', () => {
    const onToggle = jest.fn();
    const { getByRole, rerender } = render(
      <ColumnarToolbar
        {...base}
        compareWithActual={false}
        onToggleCompare={onToggle}
      />
    );
    const box = getByRole('checkbox', { name: 'Comparar con real' });
    expect(box).not.toBeChecked();
    fireEvent.click(box);
    expect(onToggle).toHaveBeenCalledWith(true);
    rerender(
      <ColumnarToolbar {...base} compareWithActual onToggleCompare={onToggle} />
    );
    expect(getByRole('checkbox', { name: 'Comparar con real' })).toBeChecked();
  });
});
