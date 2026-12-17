import type { ReactElement } from 'react';
import { renderHook } from '@testing-library/react';
import { useRowMenuRenderer } from '@/hooks/use-row-menu-renderer';
import { cellKey } from '@/lib/columnar-plan/cell-key';
import type { RowActionsMenuProps } from '@/components/columnar-plan/row-actions-menu';

const mk = (n: number) => 202701 + n;

const ROWS = [
  { id: 'r1', section: 'expense' as const },
  { id: 'r2', section: 'income' as const },
];

function setup(
  cells: Map<string, number>,
  selection: {
    rowId: string;
    monthKey: number;
    slot: 'debit' | 'credit' | 'total';
  } | null = null,
  paymentView: 'split' | 'total' = 'split'
) {
  const fns = {
    fillRight: jest.fn(),
    setRowHidden: jest.fn(),
    removeRow: jest.fn(),
    openDialog: jest.fn(),
  };
  const gridRef = { current: { getSelection: () => selection } } as never;
  const hook = renderHook(
    (p: { cells: Map<string, number> }) =>
      useRowMenuRenderer({
        gridRef,
        monthKeys: [mk(0), mk(1), mk(2)],
        rows: ROWS,
        paymentView,
        cells: p.cells,
        ...fns,
      }),
    { initialProps: { cells } }
  );
  return { ...hook, ...fns };
}

describe('useRowMenuRenderer (SC-002)', () => {
  it('mantiene la misma identidad cuando cambian las celdas', () => {
    const { result, rerender } = setup(new Map());
    const first = result.current;
    rerender({ cells: new Map([['r1:' + mk(1) + ':debit', 500]]) });
    expect(result.current).toBe(first);
  });

  const menuFor = (result: { current: (row: never) => unknown }, id = 'r1') =>
    result.current({
      id,
      name: 'Fila',
      isHidden: false,
    } as never) as ReactElement<RowActionsMenuProps>;

  it('sin selección el origen es Débito del primer mes con valor', () => {
    const { result, rerender, fillRight } = setup(new Map());
    rerender({ cells: new Map([['r1:' + mk(1) + ':debit', 500]]) });
    const el = menuFor(result);
    el.props.onFillRight();
    expect(fillRight).toHaveBeenCalledWith('r1', mk(1), ['debit']);
    expect(el.props.getSlots()).toEqual(['debit']);
  });

  it('una celda de Crédito seleccionada afecta solo Crédito', () => {
    const { result, openDialog } = setup(new Map(), {
      rowId: 'r1',
      monthKey: mk(2),
      slot: 'credit',
    });
    menuFor(result).props.onCopyToMonths();
    expect(openDialog).toHaveBeenCalledWith({
      type: 'copy',
      rowId: 'r1',
      monthKey: mk(2),
      slots: ['credit'],
    });
  });

  it('una celda total de gasto afecta ambas subcolumnas', () => {
    const { result, openDialog } = setup(
      new Map(),
      { rowId: 'r1', monthKey: mk(0), slot: 'total' },
      'total'
    );
    menuFor(result).props.onIncrease();
    expect(openDialog).toHaveBeenCalledWith({
      type: 'increase',
      rowId: 'r1',
      monthKey: mk(0),
      slots: ['debit', 'credit'],
    });
  });

  it('una fila de ingreso siempre escribe en Débito', () => {
    const { result } = setup(new Map(), {
      rowId: 'r2',
      monthKey: mk(0),
      slot: 'debit',
    });
    expect(menuFor(result, 'r2').props.getSlots()).toEqual(['debit']);
  });

  it('una selección en otra fila no cambia el origen', () => {
    const { result, openDialog } = setup(new Map(), {
      rowId: 'r2',
      monthKey: mk(2),
      slot: 'debit',
    });
    menuFor(result).props.onDuplicateMonth();
    expect(openDialog).toHaveBeenCalledWith({
      type: 'duplicate',
      monthKey: mk(0),
    });
  });

  it('sin celda seleccionada en la fila ignora Crédito y otras filas al buscar el primer mes con Débito', () => {
    const { result, openDialog } = setup(
      new Map([
        [cellKey('r1', mk(0), 'credit'), 900],
        [cellKey('r2', mk(1), 'debit'), 700],
        [cellKey('r1', mk(2), 'debit'), 300],
      ]),
      { rowId: 'r2', monthKey: mk(0), slot: 'debit' }
    );
    menuFor(result).props.onIncrease();
    expect(openDialog).toHaveBeenCalledWith({
      type: 'increase',
      rowId: 'r1',
      monthKey: mk(2),
      slots: ['debit'],
    });
  });
});
