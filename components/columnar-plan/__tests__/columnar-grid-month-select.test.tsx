import { act, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ColumnarGrid } from '@/components/columnar-plan/columnar-grid';
import { formatMonthLabel } from '@/lib/columnar-plan/months';
import {
  EXPENSE,
  INCOME,
  MONTHS,
  ROWS,
  START,
  scenarioCells,
  totalsFor,
} from './fixtures';

function setup() {
  const cells = scenarioCells();
  const utils = render(
    <ColumnarGrid
      monthKeys={MONTHS}
      rows={ROWS}
      subgroups={[]}
      cells={cells}
      totals={totalsFor(cells)}
      pendingKeys={new Set()}
      onCellChange={jest.fn()}
      onApplyChanges={jest.fn()}
      onUndo={jest.fn()}
      onRedo={jest.fn()}
    />
  );
  const cell = (row: string, mk: number, slot = 'debit') =>
    utils.container.querySelector<HTMLElement>(
      `[data-cell="${row}:${mk}:${slot}"]`
    )!;
  const selectedCells = () =>
    Array.from(
      utils.container.querySelectorAll<HTMLElement>(
        '[data-month-selected="true"]'
      )
    ).map((el) => el.getAttribute('data-cell'));
  return { ...utils, cell, selectedCells, user: userEvent.setup() };
}

const FEB = START + 1;

describe('Selección de mes desde el encabezado', () => {
  it('el encabezado ofrece un botón "Seleccionar <mes>" sin seleccionar nada', () => {
    const { getByRole, selectedCells } = setup();
    const button = getByRole('button', {
      name: `Seleccionar ${formatMonthLabel(START)}`,
    });
    expect(button).toHaveAttribute('data-month-select', String(START));
    expect(button).toHaveAttribute('aria-pressed', 'false');
    expect(button).toHaveTextContent(formatMonthLabel(START));
    expect(selectedCells()).toEqual([]);
  });

  it('un clic marca ambas subcolumnas del mes', async () => {
    const { getByRole, selectedCells, user } = setup();
    await user.click(
      getByRole('button', { name: `Seleccionar ${formatMonthLabel(FEB)}` })
    );
    expect(
      getByRole('button', { name: `Seleccionar ${formatMonthLabel(FEB)}` })
    ).toHaveAttribute('aria-pressed', 'true');
    expect(selectedCells()).toEqual(
      expect.arrayContaining([
        `${EXPENSE}:${FEB}:debit`,
        `${EXPENSE}:${FEB}:credit`,
        `${INCOME}:${FEB}:debit`,
      ])
    );
    expect(selectedCells().every((id) => id?.includes(`:${FEB}:`))).toBe(true);
  });

  it.each([['{Enter}'], [' ']])(
    'el teclado (%j) selecciona el mes con el botón enfocado',
    async (key) => {
      const { getByRole, selectedCells, user } = setup();
      getByRole('button', {
        name: `Seleccionar ${formatMonthLabel(FEB)}`,
      }).focus();
      await user.keyboard(key);
      expect(selectedCells()).toContain(`${EXPENSE}:${FEB}:credit`);
      expect(selectedCells()).toContain(`${EXPENSE}:${FEB}:debit`);
    }
  );

  it('Escape quita la selección', async () => {
    const { getByRole, selectedCells, user } = setup();
    await user.click(
      getByRole('button', { name: `Seleccionar ${formatMonthLabel(FEB)}` })
    );
    expect(selectedCells().length).toBeGreaterThan(0);
    await user.keyboard('{Escape}');
    expect(selectedCells()).toEqual([]);
  });

  it('enfocar una celda quita la selección', async () => {
    const { getByRole, cell, selectedCells, user } = setup();
    await user.click(
      getByRole('button', { name: `Seleccionar ${formatMonthLabel(FEB)}` })
    );
    act(() => cell(EXPENSE, START, 'debit').focus());
    expect(selectedCells()).toEqual([]);
  });
});
