import type { ReactElement } from 'react';
import { renderHook } from '@testing-library/react';
import { useRowMenuRenderer } from '@/hooks/use-row-menu-renderer';
import type { RowActionsMenuProps } from '@/components/columnar-plan/row-actions-menu';

const mk = (n: number) => 202701 + n;

function setup(cells: Map<string, number>) {
  const fns = {
    fillRight: jest.fn(),
    setRowHidden: jest.fn(),
    removeRow: jest.fn(),
    openDialog: jest.fn(),
  };
  const gridRef = { current: null };
  const hook = renderHook(
    (p: { cells: Map<string, number> }) =>
      useRowMenuRenderer({
        gridRef,
        monthKeys: [mk(0), mk(1), mk(2)],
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
    rerender({ cells: new Map([['r1:' + mk(1), 500]]) });
    expect(result.current).toBe(first);
  });

  it('el origen de las acciones usa las celdas más recientes', () => {
    const { result, rerender, fillRight } = setup(new Map());
    rerender({ cells: new Map([['r1:' + mk(1), 500]]) });
    const el = result.current({
      id: 'r1',
      name: 'Fila',
      isHidden: false,
    }) as ReactElement<RowActionsMenuProps>;
    el.props.onFillRight();
    expect(fillRight).toHaveBeenCalledWith('r1', mk(1));
  });
});
