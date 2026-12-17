import { useMemo, useState } from 'react';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ColumnarGrid } from '@/components/columnar-plan/columnar-grid';
import { ManageRowsDialog } from '@/components/columnar-plan/manage-rows-dialog';
import { RowActionsMenu } from '@/components/columnar-plan/row-actions-menu';
import { cellKey } from '@/lib/columnar-plan/cell-key';
import { computePlanTotals } from '@/lib/columnar-plan/calculations';
import type { ActionResult } from '@/lib/columnar-plan/api-client';
import type { ColumnarRow, ColumnarSubgroup } from '@/types/columnar-plan';
import { EXPENSE, INCOME, MONTHS, ROWS, SAVING } from './fixtures';

const ok: ActionResult = { ok: true };
const taken: ActionResult = {
  ok: false,
  field: 'name',
  message: 'Ya existe un concepto con ese nombre en esta sección',
};

function dialogProps(over: Record<string, unknown> = {}) {
  return {
    open: true,
    onOpenChange: jest.fn(),
    rows: ROWS,
    subgroups: [] as ColumnarSubgroup[],
    categories: [
      { id: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', name: 'Arriendo' },
      { id: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', name: 'Mercado' },
    ],
    onAddCategory: jest.fn().mockResolvedValue(ok),
    onAddConcept: jest.fn().mockResolvedValue(ok),
    onRenameRow: jest.fn().mockResolvedValue(ok),
    onMoveRow: jest.fn(),
    onAssignSubgroup: jest.fn().mockResolvedValue(ok),
    onAddSubgroup: jest.fn().mockResolvedValue(ok),
    onRenameSubgroup: jest.fn().mockResolvedValue(ok),
    onDeleteSubgroup: jest.fn().mockResolvedValue(ok),
    ...over,
  };
}

describe('ManageRowsDialog — nombres (FR-002a)', () => {
  it('un nombre vacío muestra el error en el mismo campo y no guarda', async () => {
    const props = dialogProps();
    render(<ManageRowsDialog {...props} />);
    const input = screen.getByLabelText('Nuevo ingreso');
    await userEvent.type(input, '   ');
    await userEvent.click(
      screen.getByRole('button', { name: 'Agregar ingreso' })
    );
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription(/obligatorio/i);
    expect(props.onAddConcept).not.toHaveBeenCalled();
  });

  it('" salario " duplica "Salario" en Ingresos: se rechaza sin llamar al servidor', async () => {
    const props = dialogProps();
    render(<ManageRowsDialog {...props} />);
    const input = screen.getByLabelText('Nuevo ingreso');
    await userEvent.type(input, ' salario ');
    await userEvent.click(
      screen.getByRole('button', { name: 'Agregar ingreso' })
    );
    expect(input).toHaveAccessibleDescription(/ya existe/i);
    expect(props.onAddConcept).not.toHaveBeenCalled();
  });

  it('el mismo nombre en Ahorros sí se permite', async () => {
    const props = dialogProps();
    render(<ManageRowsDialog {...props} />);
    await userEvent.type(screen.getByLabelText('Nuevo ahorro'), 'Salario');
    await userEvent.click(
      screen.getByRole('button', { name: 'Agregar ahorro' })
    );
    await waitFor(() =>
      expect(props.onAddConcept).toHaveBeenCalledWith('saving', 'Salario')
    );
  });

  it('muestra en el mismo campo el NAME_TAKEN que devuelve el servidor', async () => {
    const props = dialogProps({
      onAddConcept: jest.fn().mockResolvedValue(taken),
    });
    render(<ManageRowsDialog {...props} />);
    const input = screen.getByLabelText('Nuevo ingreso');
    await userEvent.type(input, 'Prima');
    await userEvent.click(
      screen.getByRole('button', { name: 'Agregar ingreso' })
    );
    await waitFor(() =>
      expect(input).toHaveAccessibleDescription(/ya existe/i)
    );
  });

  it('limpia el campo al agregar y no deja renombrar las filas de Gastos', async () => {
    const props = dialogProps();
    render(<ManageRowsDialog {...props} />);
    const input = screen.getByLabelText('Nuevo ingreso');
    await userEvent.type(input, 'Prima');
    await userEvent.click(
      screen.getByRole('button', { name: 'Agregar ingreso' })
    );
    await waitFor(() => expect(input).toHaveValue(''));
    expect(screen.queryByLabelText('Nombre de Arriendo')).toBeNull();
    expect(screen.getByLabelText('Nombre de Salario')).toBeInTheDocument();
  });

  it('renombra un ingreso al confirmar con Enter y muestra el error del servidor', async () => {
    const props = dialogProps({
      onRenameRow: jest.fn().mockResolvedValue(taken),
    });
    render(<ManageRowsDialog {...props} />);
    const input = screen.getByLabelText('Nombre de Salario');
    await userEvent.clear(input);
    await userEvent.type(input, 'Sueldo{Enter}');
    await waitFor(() =>
      expect(props.onRenameRow).toHaveBeenCalledWith(INCOME, 'Sueldo')
    );
    await waitFor(() =>
      expect(input).toHaveAccessibleDescription(/ya existe/i)
    );
  });
});

describe('ManageRowsDialog — categorías y subgrupos', () => {
  it('"Agregar categoría" solo ofrece las categorías que aún no están en el plan', async () => {
    const props = dialogProps();
    render(<ManageRowsDialog {...props} />);
    const select = screen.getByLabelText('Categoría a agregar');
    const options = within(select)
      .getAllByRole('option')
      .map((o) => o.textContent);
    expect(options).toContain('Mercado');
    expect(options).not.toContain('Arriendo');
    fireEvent.change(select, {
      target: { value: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd' },
    });
    await userEvent.click(
      screen.getByRole('button', { name: 'Agregar categoría' })
    );
    await waitFor(() =>
      expect(props.onAddCategory).toHaveBeenCalledWith(
        'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
        null
      )
    );
  });

  it('crea subgrupos con validación inline y asigna categorías', async () => {
    const hogar: ColumnarSubgroup = {
      id: 's1',
      name: 'Hogar',
      displayOrder: 0,
    };
    const props = dialogProps({ subgroups: [hogar] });
    render(<ManageRowsDialog {...props} />);
    const input = screen.getByLabelText('Nuevo subgrupo');
    await userEvent.type(input, ' hogar ');
    await userEvent.click(
      screen.getByRole('button', { name: 'Agregar subgrupo' })
    );
    expect(input).toHaveAccessibleDescription(/ya existe/i);
    expect(props.onAddSubgroup).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText('Subgrupo de Arriendo'), {
      target: { value: 's1' },
    });
    expect(props.onAssignSubgroup).toHaveBeenCalledWith(EXPENSE, 's1');
  });

  it('reordena con botones subir/bajar accesibles', async () => {
    const rows: ColumnarRow[] = [
      ...ROWS,
      { ...ROWS[0], id: 'i2', name: 'Prima', displayOrder: 1 },
    ];
    const props = dialogProps({ rows });
    render(<ManageRowsDialog {...props} />);
    expect(
      screen.getByRole('button', { name: 'Subir Salario' })
    ).toBeDisabled();
    await userEvent.click(
      screen.getByRole('button', { name: 'Bajar Salario' })
    );
    expect(props.onMoveRow).toHaveBeenCalledWith(INCOME, 'down');
  });
});

function GridWithHidden({
  rows,
  onRemove = jest.fn(),
}: {
  rows: ColumnarRow[];
  onRemove?: (id: string) => void;
}) {
  const cells = useMemo(() => {
    const m = new Map<string, number>();
    for (const mk of MONTHS) {
      m.set(cellKey(INCOME, mk, 'debit'), 10_000_000 * 100);
      m.set(cellKey(EXPENSE, mk, 'debit'), 6_000_000 * 100);
      m.set(cellKey(SAVING, mk, 'debit'), 1_000_000 * 100);
    }
    return m;
  }, []);
  const totals = useMemo(
    () =>
      computePlanTotals({
        monthKeys: MONTHS,
        rows,
        subgroups: [],
        cells,
        initialBalance: 0,
      }),
    [rows, cells]
  );
  const [, force] = useState(0);
  void force;
  return (
    <ColumnarGrid
      monthKeys={MONTHS}
      rows={rows}
      subgroups={[]}
      cells={cells}
      totals={totals}
      pendingKeys={new Set()}
      onCellChange={jest.fn()}
      renderRowMenu={(row) => (
        <RowActionsMenu
          rowName={row.name}
          isHidden={row.isHidden}
          getSlots={() => ['debit']}
          onFillRight={jest.fn()}
          onCopyToMonths={jest.fn()}
          onIncrease={jest.fn()}
          onDuplicateMonth={jest.fn()}
          onToggleHidden={jest.fn()}
          onRemove={() => onRemove(row.id)}
        />
      )}
    />
  );
}

describe('filas ocultas, quitar y categoría eliminada', () => {
  const hiddenRows = ROWS.map((r) =>
    r.id === EXPENSE ? { ...r, isHidden: true } : r
  );

  it('una fila oculta no se muestra ni suma; "Mostrar ocultas" la muestra atenuada', async () => {
    const { container } = render(<GridWithHidden rows={hiddenRows} />);
    expect(container.querySelector(`[data-row="${EXPENSE}"]`)).toBeNull();
    // Saldo = 10M − 0 (gasto oculto) − 1M = 9M, no 3M.
    expect(
      container.querySelector('[data-testid="columnar-grid"]')!.textContent
    ).toMatch(/9\.000\.000/);

    await userEvent.click(
      screen.getByRole('switch', { name: /mostrar ocultas/i })
    );
    const row = container.querySelector(`[data-row="${EXPENSE}"]`)!;
    expect(row).toHaveAttribute('data-hidden-row', 'true');
    expect(row.className).toMatch(/opacity-50/);
  });

  it('sin filas ocultas no aparece el interruptor', () => {
    render(<GridWithHidden rows={ROWS} />);
    expect(
      screen.queryByRole('switch', { name: /mostrar ocultas/i })
    ).toBeNull();
  });

  it('quitar pide confirmación antes de eliminar', async () => {
    const onRemove = jest.fn();
    render(<GridWithHidden rows={ROWS} onRemove={onRemove} />);
    await userEvent.click(
      screen.getByRole('button', { name: 'Acciones de Salario' })
    );
    await userEvent.click(
      await screen.findByRole('menuitem', { name: /quitar/i })
    );
    expect(onRemove).not.toHaveBeenCalled();
    expect(
      await screen.findByText(/se eliminarán sus montos de todos los meses/i)
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Quitar' }));
    expect(onRemove).toHaveBeenCalledWith(INCOME);
  });

  it('cancelar la confirmación no elimina', async () => {
    const onRemove = jest.fn();
    render(<GridWithHidden rows={ROWS} onRemove={onRemove} />);
    await userEvent.click(
      screen.getByRole('button', { name: 'Acciones de Salario' })
    );
    await userEvent.click(
      await screen.findByRole('menuitem', { name: /quitar/i })
    );
    await userEvent.click(
      await screen.findByRole('button', { name: 'Cancelar' })
    );
    expect(onRemove).not.toHaveBeenCalled();
  });

  it('una fila con categoría eliminada muestra "categoría eliminada"', () => {
    const rows = ROWS.map((r) =>
      r.id === EXPENSE ? { ...r, categoryId: null, categoryDeleted: true } : r
    );
    render(<GridWithHidden rows={rows} />);
    expect(screen.getByText('categoría eliminada')).toBeInTheDocument();
  });
});
