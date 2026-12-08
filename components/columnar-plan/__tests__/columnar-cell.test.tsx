import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ColumnarCell } from '@/components/columnar-plan/columnar-cell';
import { formatCop as rawFormatCop } from '@/lib/columnar-plan/money';
import {
  GridHarness,
  INCOME,
  EXPENSE,
  MARCH,
  START,
  scenarioCells,
} from './fixtures';

// Intl usa espacio de no separación; el matcher normaliza solo lo recibido.
const formatCop = (c: number) => rawFormatCop(c).replace(/\s/g, ' ');

function renderCell(
  props: Partial<React.ComponentProps<typeof ColumnarCell>> = {}
) {
  const onCommit = jest.fn();
  const utils = render(
    <table>
      <tbody>
        <tr>
          <ColumnarCell
            rowId={INCOME}
            monthKey={START}
            cents={150_000_000}
            pending={false}
            onCommit={onCommit}
            {...props}
          />
        </tr>
      </tbody>
    </table>
  );
  const cell = () =>
    utils.container.querySelector<HTMLElement>(
      `[data-cell="${INCOME}:${START}"]`
    )!;
  return { ...utils, onCommit, cell };
}

describe('ColumnarCell', () => {
  it('confirma con Enter un monto en formato colombiano', async () => {
    const user = userEvent.setup();
    const { onCommit, cell } = renderCell();
    await user.click(cell());
    await user.keyboard('{Control>}a{/Control}$ 1.250.000{Enter}');
    expect(onCommit).toHaveBeenCalledWith(INCOME, START, 125_000_000);
  });

  it('celda vacía = 0', async () => {
    const user = userEvent.setup();
    const { onCommit, cell } = renderCell();
    await user.click(cell());
    await user.keyboard('{Control>}a{/Control}{Backspace}{Enter}');
    expect(onCommit).toHaveBeenCalledWith(INCOME, START, 0);
  });

  it.each([
    ['abc', 'Ingresa un número válido'],
    ['-5', 'No se permiten valores negativos'],
    ['1,234', 'Máximo 2 decimales'],
    ['1.000.000.000.000', 'Máximo 999.999.999.999'],
  ])(
    'error en línea para "%s" y conserva el valor anterior',
    async (text, msg) => {
      const user = userEvent.setup();
      const { onCommit, cell } = renderCell();
      await user.click(cell());
      await user.keyboard(`{Control>}a{/Control}${text}{Enter}`);
      expect(within(cell()).getByText(msg)).toBeInTheDocument();
      expect(onCommit).not.toHaveBeenCalled();

      await user.keyboard('{Escape}');
      expect(within(cell()).queryByText(msg)).toBeNull();
      expect(cell()).toHaveTextContent(formatCop(150_000_000));
    }
  );

  it('Esc cancela sin guardar', async () => {
    const user = userEvent.setup();
    const { onCommit, cell } = renderCell();
    await user.click(cell());
    await user.keyboard('999{Escape}');
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('data-pending refleja guardado pendiente o fallido', () => {
    const { cell } = renderCell({ pending: true });
    expect(cell()).toHaveAttribute('data-pending', 'true');
  });

  it('no llama a onCommit si el valor no cambió', async () => {
    const user = userEvent.setup();
    const { onCommit, cell } = renderCell();
    await user.click(cell());
    await user.keyboard('{Enter}');
    expect(onCommit).not.toHaveBeenCalled();
  });
});

describe('Edición dentro de la grilla', () => {
  it('actualiza subtotales y saldo acumulado de ese mes y los siguientes', async () => {
    const user = userEvent.setup();
    const { container } = render(<GridHarness initial={scenarioCells()} />);
    const agg = (name: string, mk: number) =>
      container.querySelector<HTMLElement>(
        `[data-aggregate="${name}"][data-month="${mk}"]`
      )!;

    // Antes: neto 3M por mes, saldo de marzo = 9M.
    expect(agg('cumulative', MARCH)).toHaveTextContent(formatCop(900_000_000));

    const cell = container.querySelector<HTMLElement>(
      `[data-cell="${EXPENSE}:${MARCH}"]`
    )!;
    await user.click(cell);
    await user.keyboard('{Control>}a{/Control}7000000{Enter}');

    expect(agg('expense', MARCH)).toHaveTextContent(formatCop(700_000_000));
    expect(agg('net', MARCH)).toHaveTextContent(formatCop(200_000_000));
    // Mes anterior intacto; este y los siguientes bajan 1M.
    expect(agg('cumulative', MARCH - 1)).toHaveTextContent(
      formatCop(600_000_000)
    );
    expect(agg('cumulative', MARCH)).toHaveTextContent(formatCop(800_000_000));
    expect(agg('cumulative', MARCH + 1)).toHaveTextContent(
      formatCop(1_100_000_000)
    );
    expect(screen.getAllByText('Neto del mes').length).toBeGreaterThan(0);
  });
});
