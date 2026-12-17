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
  byCell: new Map([
    [
      `${EXPENSE}:${JAN}:debit`,
      { budget: 5_500_000 * 100, spent: 5_200_000 * 100, diff: 500_000 * 100 },
    ],
    [
      `${EXPENSE}:${JAN}:credit`,
      {
        budget: 1_000_000 * 100,
        spent: 1_200_000 * 100,
        diff: -1_000_000 * 100,
      },
    ],
    [
      `${EXPENSE}:${JAN}:total`,
      { budget: 6_500_000 * 100, spent: 6_400_000 * 100, diff: -500_000 * 100 },
    ],
  ]),
  incomeByMonth: new Map([[JAN, 9_800_000 * 100]]),
};

function renderGrid(
  comp: ColumnarComparison | null,
  paymentView: 'split' | 'total' = 'split'
) {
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
      paymentView={paymentView}
      comparison={comp}
    />
  );
}

const cellAt = (container: HTMLElement, id: string) =>
  container.querySelector(`[data-cell="${id}"]`) as HTMLElement;

describe('comparar con real', () => {
  it('Débito muestra su simulado, presupuesto real, gasto real y diferencia (solo lectura)', () => {
    const { container } = renderGrid(comparison);
    const td = cellAt(container, `${EXPENSE}:${JAN}:debit`);
    expect(td.textContent).toContain('6.000.000'); // simulado
    const actual = within(td).getByTestId('actual-block');
    expect(actual.getAttribute('data-compare')).toBe(`${EXPENSE}:${JAN}:debit`);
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
    expect(actual.querySelector('input')).toBeNull();
  });

  it('Crédito muestra su propio real, independiente de Débito', () => {
    const { container } = renderGrid(comparison);
    const actual = within(
      cellAt(container, `${EXPENSE}:${JAN}:credit`)
    ).getByTestId('actual-block');
    expect(actual.getAttribute('data-compare')).toBe(
      `${EXPENSE}:${JAN}:credit`
    );
    expect(within(actual).getByTestId('actual-budget').textContent).toContain(
      '1.000.000'
    );
    expect(within(actual).getByTestId('actual-spent').textContent).toContain(
      '1.200.000'
    );
    const diff = within(actual).getByTestId('actual-diff');
    expect(diff.textContent).toContain('1.000.000');
    expect(diff.getAttribute('data-diff')).toBe('negative');
  });

  it('en vista de solo total muestra la suma de ambas subcolumnas', () => {
    const { container } = renderGrid(comparison, 'total');
    const actual = within(
      cellAt(container, `${EXPENSE}:${JAN}:total`)
    ).getByTestId('actual-block');
    expect(actual.getAttribute('data-compare')).toBe(`${EXPENSE}:${JAN}:total`);
    expect(within(actual).getByTestId('actual-budget').textContent).toContain(
      '6.500.000'
    );
    expect(within(actual).getByTestId('actual-spent').textContent).toContain(
      '6.400.000'
    );
    expect(
      within(actual).getByTestId('actual-diff').getAttribute('data-diff')
    ).toBe('negative');
  });

  it('mes sin periodo: solo el simulado', () => {
    const { container } = renderGrid(comparison);
    const td = cellAt(container, `${EXPENSE}:${FEB}:debit`);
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
    const td = cellAt(container, `${INCOME}:${JAN}:debit`);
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
