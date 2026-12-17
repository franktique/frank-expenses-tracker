import { render, within } from '@testing-library/react';
import { ColumnarGrid } from '@/components/columnar-plan/columnar-grid';
import { ColumnarToolbar } from '@/components/columnar-plan/columnar-toolbar';
import { cellKey } from '@/lib/columnar-plan/cell-key';
import {
  EXPENSE,
  MARCH,
  MONTHS,
  ROWS,
  START,
  scenarioCells,
  totalsFor,
} from './fixtures';

function renderPlan(cells: Map<string, number>) {
  const totals = totalsFor(cells);
  const utils = render(
    <>
      <ColumnarToolbar
        name="Proyección 2027"
        initialBalanceCents={0}
        startMonthKey={START}
        monthCount={MONTHS.length}
        firstNegativeMonthKey={totals.firstNegativeMonthKey}
        saveStatus="saved"
        onSetInitialBalance={jest.fn()}
        onAddMonth={jest.fn()}
        onPrependMonth={jest.fn()}
        onAddYear={jest.fn()}
        onDeleteMonth={jest.fn()}
        onJumpToMonth={jest.fn()}
      />
      <ColumnarGrid
        monthKeys={MONTHS}
        rows={ROWS}
        subgroups={[]}
        cells={cells}
        totals={totals}
        pendingKeys={new Set()}
        onCellChange={jest.fn()}
      />
    </>
  );
  return utils;
}

const q = (c: HTMLElement, sel: string) =>
  Array.from(c.querySelectorAll<HTMLElement>(sel));

describe('SC-007: primer mes negativo', () => {
  it('marca solo Neto / Saldo acumulado < 0 y una única primera celda negativa', () => {
    // Gasto de mar 2027 = 20.000.000 → neto mar −11M, saldo mar −5M, abr −2M.
    const cells = scenarioCells({
      [cellKey(EXPENSE, MARCH, 'debit')]: 20_000_000 * 100,
    });
    const { container, getByTestId } = renderPlan(cells);

    const negatives = q(container, '[data-negative="true"]');
    const negativeIds = negatives.map(
      (el) =>
        `${el.getAttribute('data-aggregate')}:${el.getAttribute('data-month')}`
    );
    expect(negativeIds.sort()).toEqual(
      [`net:${MARCH}`, `cumulative:${MARCH}`, `cumulative:${MARCH + 1}`].sort()
    );
    negatives.forEach((el) => {
      expect(['net', 'cumulative']).toContain(
        el.getAttribute('data-aggregate')
      );
    });

    const first = q(container, '[data-first-negative="true"]');
    expect(first).toHaveLength(1);
    expect(first[0]).toHaveAttribute('data-aggregate', 'cumulative');
    expect(first[0]).toHaveAttribute('data-month', String(MARCH));
    expect(
      within(first[0]).getByLabelText('Primer mes con saldo negativo')
    ).toBeInTheDocument();

    expect(getByTestId('first-negative-indicator')).toHaveTextContent(
      'Saldo negativo desde mar 2027'
    );
  });

  it('sin negativos no hay chip ni data-first-negative', () => {
    const { container, queryByTestId } = renderPlan(scenarioCells());
    expect(q(container, '[data-negative="true"]')).toHaveLength(0);
    expect(q(container, '[data-first-negative="true"]')).toHaveLength(0);
    expect(queryByTestId('first-negative-indicator')).toBeNull();
  });
});
