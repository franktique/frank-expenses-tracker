import { useMemo, useRef, useState } from 'react';
import { fireEvent, render, within } from '@testing-library/react';
import {
  ColumnarGrid,
  type ColumnarGridHandle,
} from '@/components/columnar-plan/columnar-grid';
import { ColumnarToolbar } from '@/components/columnar-plan/columnar-toolbar';
import { cellKey } from '@/lib/columnar-plan/cell-key';
import { computePlanTotals } from '@/lib/columnar-plan/calculations';
import { monthRange, toMonthKey } from '@/lib/columnar-plan/months';
import type { ColumnarViewState } from '@/types/columnar-plan';
import { EXPENSE, INCOME, ROWS, SAVING, scenarioCells } from './fixtures';

// Plan de 24 meses (2027–2028): 10M / 6M / 1M cada mes, en centavos.
const START = toMonthKey(2027, 0);
const MONTHS = monthRange(START, 24);
const cells = (() => {
  const m = new Map<string, number>();
  for (const mk of MONTHS) {
    m.set(cellKey(INCOME, mk, 'debit'), 10_000_000 * 100);
    m.set(cellKey(EXPENSE, mk, 'debit'), 6_000_000 * 100);
    m.set(cellKey(SAVING, mk, 'debit'), 1_000_000 * 100);
  }
  return m;
})();
void scenarioCells;

function Harness({
  initialView = {},
  initialBalance = 0,
  onViewState,
}: {
  initialView?: ColumnarViewState;
  initialBalance?: number;
  onViewState?: (v: ColumnarViewState) => void;
}) {
  const [view, setView] = useState(initialView);
  const ref = useRef<ColumnarGridHandle>(null);
  const totals = useMemo(
    () =>
      computePlanTotals({
        monthKeys: MONTHS,
        rows: ROWS,
        subgroups: [],
        cells,
        initialBalance,
      }),
    [initialBalance]
  );
  return (
    <>
      <ColumnarToolbar
        name="Plan"
        initialBalanceCents={initialBalance}
        startMonthKey={START}
        monthCount={MONTHS.length}
        firstNegativeMonthKey={totals.firstNegativeMonthKey}
        saveStatus="saved"
        onSetInitialBalance={jest.fn()}
        onAddMonth={jest.fn()}
        onPrependMonth={jest.fn()}
        onAddYear={jest.fn()}
        onDeleteMonth={jest.fn()}
        onJumpToMonth={(mk) => ref.current?.scrollToMonth(mk)}
      />
      <ColumnarGrid
        ref={ref}
        monthKeys={MONTHS}
        rows={ROWS}
        subgroups={[]}
        cells={cells}
        totals={totals}
        pendingKeys={new Set()}
        onCellChange={jest.fn()}
        viewState={view}
        onViewStateChange={(next) => {
          setView(next);
          onViewState?.(next);
        }}
      />
    </>
  );
}

const q = (c: HTMLElement, sel: string) =>
  Array.from(c.querySelectorAll<HTMLElement>(sel));
const text = (c: HTMLElement, sel: string) =>
  c.querySelector(sel)?.textContent?.replace(/\s/g, ' ') ?? null;

describe('US3: colapso y totales', () => {
  it('colapsar Gastos oculta el detalle pero conserva el subtotal por mes', () => {
    const { container, getByRole } = render(<Harness />);
    expect(container.querySelector(`[data-row="${EXPENSE}"]`)).not.toBeNull();
    fireEvent.click(getByRole('button', { name: 'Colapsar Gastos' }));
    expect(container.querySelector(`[data-row="${EXPENSE}"]`)).toBeNull();
    expect(container.querySelector(`[data-row="${INCOME}"]`)).not.toBeNull();
    const debit = q(container, '[data-aggregate="expense:debit"][data-month]');
    const credit = q(
      container,
      '[data-aggregate="expense:credit"][data-month]'
    );
    expect(debit).toHaveLength(24);
    expect(credit).toHaveLength(24);
    expect(debit[0].textContent).toContain('6.000.000');
    expect(credit[0].textContent).toContain('0');
    getByRole('button', { name: 'Expandir Gastos' });
  });

  it('colapsar un año deja solo "Total <año>" con la suma correcta', () => {
    const { container, getByRole } = render(<Harness />);
    fireEvent.click(getByRole('button', { name: 'Colapsar 2027' }));
    const months2027 = MONTHS.slice(0, 12);
    for (const mk of months2027) {
      expect(container.querySelector(`[data-month-header="${mk}"]`)).toBeNull();
      expect(
        container.querySelector(`[data-cell="${INCOME}:${mk}:debit"]`)
      ).toBeNull();
    }
    expect(
      container.querySelector(`[data-month-header="${MONTHS[12]}"]`)
    ).not.toBeNull();
    // 12 × 10.000.000
    expect(text(container, `[data-year-total="${INCOME}:2027"]`)).toContain(
      '120.000.000'
    );
    expect(text(container, '[data-year-total="expense:2027"]')).toContain(
      '72.000.000'
    );
  });

  it('muestra Total y Promedio por fila (promedio = total / todos los meses)', () => {
    const { container } = render(<Harness />);
    expect(text(container, `[data-row-total="${INCOME}"]`)).toContain(
      '240.000.000'
    );
    expect(text(container, `[data-row-average="${INCOME}"]`)).toContain(
      '10.000.000'
    );
    expect(text(container, '[data-row-total="expense"]')).toContain(
      '144.000.000'
    );
    expect(text(container, '[data-row-average="expense"]')).toContain(
      '6.000.000'
    );
  });

  it('en filas de saldo, Total y Total anual son el valor al cierre y Promedio es "—"', () => {
    const { container } = render(<Harness />);
    // Neto mensual 3M → cierre 2027 = 36M, cierre 2028 = 72M.
    const total = container.querySelector<HTMLElement>(
      '[data-row-total="cumulative"]'
    )!;
    expect(total.textContent).toContain('72.000.000');
    expect(total.getAttribute('title')).toBe('Valor al cierre');
    expect(text(container, '[data-year-total="cumulative:2027"]')).toContain(
      '36.000.000'
    );
    expect(text(container, '[data-row-average="cumulative"]')?.trim()).toBe(
      '—'
    );
    for (const id of ['cumulativeSavings', 'availablePlusSaved']) {
      expect(text(container, `[data-row-average="${id}"]`)?.trim()).toBe('—');
    }
    // Neto es flujo: suma y promedio.
    expect(text(container, '[data-row-total="net"]')).toContain('72.000.000');
    expect(text(container, '[data-row-average="net"]')).toContain('3.000.000');
  });

  it('reabrir el plan conserva el colapso (viewState del servidor)', () => {
    const { container, getByRole } = render(
      <Harness
        initialView={{ collapsedSections: ['income'], collapsedYears: [2027] }}
      />
    );
    expect(container.querySelector(`[data-row="${INCOME}"]`)).toBeNull();
    expect(
      container.querySelector(`[data-month-header="${MONTHS[0]}"]`)
    ).toBeNull();
    getByRole('button', { name: 'Expandir Ingresos' });
    getByRole('button', { name: 'Expandir 2027' });
  });

  it('el chip de primer negativo expande el año colapsado', () => {
    // Saldo inicial −100M: ya es negativo en ene 2027.
    const onViewState = jest.fn();
    const { container, getByTestId } = render(
      <Harness
        initialBalance={-100_000_000 * 100}
        initialView={{ collapsedYears: [2027] }}
        onViewState={onViewState}
      />
    );
    expect(
      container.querySelector(`[data-month-header="${MONTHS[0]}"]`)
    ).toBeNull();
    // El encabezado colapsado lleva el indicador.
    expect(
      within(
        container.querySelector('[data-year-header-total="2027"]')!
      ).getByLabelText('Primer mes con saldo negativo')
    ).toBeTruthy();
    fireEvent.click(getByTestId('first-negative-indicator'));
    expect(onViewState).toHaveBeenCalledWith(
      expect.objectContaining({ collapsedYears: [] })
    );
    expect(
      container.querySelector(`[data-month-header="${MONTHS[0]}"]`)
    ).not.toBeNull();
  });
});
