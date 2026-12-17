import { act, fireEvent, render, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ColumnarGrid } from '@/components/columnar-plan/columnar-grid';
import { cellKey } from '@/lib/columnar-plan/cell-key';
import type { DropTarget } from '@/lib/columnar-plan/fill-actions';
import { formatMonthLabel } from '@/lib/columnar-plan/months';
import {
  EXPENSE,
  INCOME,
  MONTHS,
  ROWS,
  SAVING,
  START,
  totalsFor,
} from './fixtures';
import { installPointerEvent } from './pointer-event-polyfill';

installPointerEvent();

const PESOS_80K = 80_000 * 100;

let frames: FrameRequestCallback[];
const flushFrames = () =>
  act(() => {
    const pending = frames;
    frames = [];
    pending.forEach((cb) => cb(0));
  });

beforeEach(() => {
  frames = [];
  window.innerWidth = 1024;
  jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
    frames.push(cb);
    return frames.length;
  });
  jest.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {
    frames = [];
  });
});
afterEach(() => jest.restoreAllMocks());

/** `clientX` = desplazamiento en meses desde enero; negativo = fuera. */
const resolveFillColumnAt = (x: number): DropTarget | null =>
  x < 0
    ? null
    : x >= 1000
      ? { kind: 'year', year: 2027 }
      : { kind: 'month', monthKey: START + x };

function setup(initial: Record<string, number>) {
  const cells = new Map(Object.entries(initial));
  const onApplyFill = jest.fn();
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
      onApplyFill={onApplyFill}
      resolveFillColumnAt={resolveFillColumnAt}
    />
  );
  const grid = utils.getByTestId('columnar-grid');
  const cell = (row: string, mk: number, slot = 'debit') =>
    utils.container.querySelector<HTMLElement>(
      `[data-cell="${row}:${mk}:${slot}"]`
    )!;
  const targets = () =>
    Array.from(
      utils.container.querySelectorAll<HTMLElement>('[data-fill-target="true"]')
    ).map((el) => el.getAttribute('data-cell'));
  const startDrag = (init: Record<string, unknown> = {}) =>
    fireEvent.pointerDown(utils.getByTestId('fill-handle'), {
      pointerId: 1,
      button: 0,
      pointerType: 'mouse',
      clientX: 0,
      ...init,
    });
  const moveTo = (x: number) => {
    fireEvent.pointerMove(grid, { pointerId: 1, clientX: x, clientY: 0 });
    flushFrames();
  };
  const dropAt = (x: number) =>
    fireEvent.pointerUp(grid, { pointerId: 1, clientX: x, clientY: 0 });
  return {
    ...utils,
    grid,
    cell,
    targets,
    startDrag,
    moveTo,
    dropAt,
    onApplyFill,
    user: userEvent.setup(),
  };
}

const focusCell = (el: HTMLElement) => act(() => el.focus());

const change = (
  rowId: string,
  monthKey: number,
  paymentType: 'debit' | 'credit',
  after: number
) => ({ rowId, monthKey, paymentType, before: 0, after });

describe('Tirador de relleno', () => {
  it('aparece solo en la celda enfocada, nunca en filas de totales', () => {
    const { getAllByTestId, queryByTestId, cell } = setup({});
    expect(queryByTestId('fill-handle')).toBeNull();
    focusCell(cell(EXPENSE, START, 'credit'));
    const handles = getAllByTestId('fill-handle');
    expect(handles).toHaveLength(1);
    expect(handles[0].closest('td')).toBe(cell(EXPENSE, START, 'credit'));
    expect(handles[0].closest('[data-aggregate]')).toBeNull();
  });

  it('no aparece por debajo de 768 px', () => {
    window.innerWidth = 500;
    const { queryByTestId, cell } = setup({});
    focusCell(cell(EXPENSE, START, 'credit'));
    expect(queryByTestId('fill-handle')).toBeNull();
  });

  it('un puntero táctil no inicia el arrastre', () => {
    const { cell, startDrag, queryByTestId, onApplyFill, moveTo, dropAt } =
      setup({ [cellKey(EXPENSE, START, 'credit')]: PESOS_80K });
    focusCell(cell(EXPENSE, START, 'credit'));
    startDrag({ pointerType: 'touch' });
    moveTo(3);
    dropAt(3);
    expect(queryByTestId('fill-tooltip')).toBeNull();
    expect(onApplyFill).not.toHaveBeenCalled();
  });

  it('Crédito ene arrastrado a abr resalta solo Crédito feb–abr y rellena al soltar', () => {
    const {
      cell,
      targets,
      startDrag,
      moveTo,
      dropAt,
      getByTestId,
      onApplyFill,
    } = setup({ [cellKey(EXPENSE, START, 'credit')]: PESOS_80K });
    focusCell(cell(EXPENSE, START, 'credit'));
    startDrag();
    moveTo(3);

    expect(targets()).toEqual([
      `${EXPENSE}:${START + 1}:credit`,
      `${EXPENSE}:${START + 2}:credit`,
      `${EXPENSE}:${START + 3}:credit`,
    ]);
    expect(getByTestId('fill-tooltip')).toHaveTextContent(
      `Hasta: ${formatMonthLabel(START + 3)}`
    );
    expect(getByTestId('fill-tooltip')).toHaveAttribute('role', 'status');
    expect(onApplyFill).not.toHaveBeenCalled();

    dropAt(3);
    expect(onApplyFill).toHaveBeenCalledTimes(1);
    expect(onApplyFill).toHaveBeenCalledWith({
      changes: [1, 2, 3].map((i) =>
        change(EXPENSE, START + i, 'credit', PESOS_80K)
      ),
      targetMonthKeys: [START + 1, START + 2, START + 3],
      collapsedChanged: 0,
    });
    expect(targets()).toEqual([]);
    expect(getByTestId('action-result')).toHaveTextContent(
      '3 celdas rellenadas'
    );
  });

  it('un rango de tres filas copia el valor de cada fila', async () => {
    const { cell, user, startDrag, moveTo, dropAt, onApplyFill } = setup({
      [cellKey(INCOME, START, 'debit')]: 10_000_000 * 100,
      [cellKey(EXPENSE, START, 'debit')]: 6_000_000 * 100,
      [cellKey(SAVING, START, 'debit')]: 1_000_000 * 100,
    });
    focusCell(cell(INCOME, START));
    await user.keyboard('{Shift>}{ArrowDown}{ArrowDown}{/Shift}');
    startDrag();
    moveTo(1);
    dropAt(1);
    expect(onApplyFill).toHaveBeenCalledWith({
      changes: [
        change(INCOME, START + 1, 'debit', 10_000_000 * 100),
        change(EXPENSE, START + 1, 'debit', 6_000_000 * 100),
        change(SAVING, START + 1, 'debit', 1_000_000 * 100),
      ],
      targetMonthKeys: [START + 1],
      collapsedChanged: 0,
    });
  });

  it('un mes seleccionado desde el encabezado copia ambas subcolumnas de todas las filas', async () => {
    const { getByRole, user, startDrag, moveTo, dropAt, onApplyFill, cell } =
      setup({
        [cellKey(INCOME, START, 'debit')]: 100,
        [cellKey(EXPENSE, START, 'debit')]: 200,
        [cellKey(EXPENSE, START, 'credit')]: 300,
        [cellKey(SAVING, START, 'debit')]: 400,
      });
    await user.click(
      getByRole('button', { name: `Seleccionar ${formatMonthLabel(START)}` })
    );
    expect(
      within(cell(SAVING, START)).getByTestId('fill-handle')
    ).toBeInTheDocument();
    startDrag();
    moveTo(1);
    dropAt(1);
    expect(onApplyFill).toHaveBeenCalledWith({
      changes: [
        change(INCOME, START + 1, 'debit', 100),
        change(EXPENSE, START + 1, 'debit', 200),
        change(EXPENSE, START + 1, 'credit', 300),
        change(SAVING, START + 1, 'debit', 400),
      ],
      targetMonthKeys: [START + 1],
      collapsedChanged: 0,
    });
  });

  it('soltar sobre la columna del año termina en su último mes y conserva la subcolumna', () => {
    const { cell, startDrag, moveTo, dropAt, getByTestId, onApplyFill } = setup(
      { [cellKey(EXPENSE, START, 'credit')]: PESOS_80K }
    );
    focusCell(cell(EXPENSE, START, 'credit'));
    startDrag();
    moveTo(1000);
    expect(getByTestId('fill-tooltip')).toHaveTextContent(
      `Hasta: ${formatMonthLabel(START + 11)}`
    );
    dropAt(1000);
    const plan = onApplyFill.mock.calls[0][0];
    expect(plan.targetMonthKeys).toEqual(MONTHS.slice(1));
    expect(plan.changes).toEqual(
      MONTHS.slice(1).map((mk) => change(EXPENSE, mk, 'credit', PESOS_80K))
    );
  });

  it('Escape durante el arrastre deja valores y vista previa intactos', () => {
    const {
      cell,
      targets,
      startDrag,
      moveTo,
      queryByTestId,
      onApplyFill,
      dropAt,
    } = setup({ [cellKey(EXPENSE, START, 'credit')]: PESOS_80K });
    focusCell(cell(EXPENSE, START, 'credit'));
    startDrag();
    moveTo(3);
    expect(targets()).toHaveLength(3);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(targets()).toEqual([]);
    expect(queryByTestId('fill-tooltip')).toBeNull();
    dropAt(3);
    expect(onApplyFill).not.toHaveBeenCalled();
  });
});
