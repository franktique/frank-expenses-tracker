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
            slot="debit"
            paymentType="debit"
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
      `[data-cell="${INCOME}:${START}:debit"]`
    )!;
  return { ...utils, onCommit, cell };
}

describe('ColumnarCell', () => {
  it('confirma con Enter un monto en formato colombiano', async () => {
    const user = userEvent.setup();
    const { onCommit, cell } = renderCell();
    await user.click(cell());
    await user.keyboard('{Control>}a{/Control}$ 1.250.000{Enter}');
    expect(onCommit).toHaveBeenCalledWith(INCOME, START, 'debit', 125_000_000);
  });

  it('celda vacía = 0', async () => {
    const user = userEvent.setup();
    const { onCommit, cell } = renderCell();
    await user.click(cell());
    await user.keyboard('{Control>}a{/Control}{Backspace}{Enter}');
    expect(onCommit).toHaveBeenCalledWith(INCOME, START, 'debit', 0);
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

describe('Celdas divididas en Débito y Crédito', () => {
  const breakdown = { debit: 30_000_000, credit: 12_000_000 };
  const text = `Débito ${rawFormatCop(30_000_000)} · Crédito ${rawFormatCop(12_000_000)} · Total ${rawFormatCop(42_000_000)}`;

  it('la celda de Crédito confirma el valor con paymentType credit', async () => {
    const user = userEvent.setup();
    const { onCommit, container } = renderCell({
      rowId: EXPENSE,
      slot: 'credit',
      paymentType: 'credit',
      cents: breakdown.credit,
      breakdown,
    });
    const credit = container.querySelector<HTMLElement>(
      `[data-cell="${EXPENSE}:${START}:credit"]`
    )!;
    expect(credit).toHaveAttribute('data-col-month', String(START));
    await user.click(credit);
    await user.keyboard('{Control>}a{/Control}500000{Enter}');
    expect(onCommit).toHaveBeenCalledTimes(1);
    expect(onCommit).toHaveBeenCalledWith(EXPENSE, START, 'credit', 50_000_000);
  });

  it('muestra el desglose en el tooltip y el aria-label', () => {
    const { container } = renderCell({
      rowId: EXPENSE,
      slot: 'debit',
      paymentType: 'debit',
      cents: breakdown.debit,
      breakdown,
    });
    const debit = container.querySelector<HTMLElement>(
      `[data-cell="${EXPENSE}:${START}:debit"]`
    )!;
    expect(debit.getAttribute('title')).toBe(text);
    expect(debit.getAttribute('aria-label')).toBe(text);
    expect(debit).not.toHaveAttribute('aria-readonly');
  });

  it('el total de una fila de gasto es de solo lectura', async () => {
    const user = userEvent.setup();
    const { onCommit, container } = renderCell({
      rowId: EXPENSE,
      slot: 'total',
      paymentType: 'debit',
      cents: 42_000_000,
      breakdown,
      readOnly: true,
    });
    const total = container.querySelector<HTMLElement>(
      `[data-cell="${EXPENSE}:${START}:total"]`
    )!;
    expect(total).toHaveAttribute('aria-readonly', 'true');
    expect(total.getAttribute('title')).toBe(
      'Cambia a Débito/Crédito para editar'
    );
    expect(total.getAttribute('aria-label')).toBe(text);
    expect(total).toHaveTextContent(formatCop(42_000_000));

    await user.click(total);
    await user.keyboard('{Enter}');
    await user.keyboard('5');
    expect(within(total).queryByRole('textbox')).toBeNull();
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('una celda de ingreso ocupa Débito y Crédito', () => {
    const { cell } = renderCell({ colSpan: 2 });
    expect(cell()).toHaveAttribute('colspan', '2');
    expect(cell().getAttribute('title')).toBeNull();
    expect(cell().getAttribute('aria-label')).toBeNull();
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
      `[data-cell="${EXPENSE}:${MARCH}:debit"]`
    )!;
    await user.click(cell);
    await user.keyboard('{Control>}a{/Control}7000000{Enter}');

    expect(agg('expense:debit', MARCH)).toHaveTextContent(
      formatCop(700_000_000)
    );
    expect(agg('expense:credit', MARCH)).toHaveTextContent(formatCop(0));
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

describe('ColumnarCell con allowNegative (ahorros)', () => {
  it('"-" abre la edición y Enter confirma el retiro', async () => {
    const user = userEvent.setup();
    const { onCommit, cell } = renderCell({ allowNegative: true });
    cell().focus();
    await user.keyboard('-500.000{Enter}');
    expect(onCommit).toHaveBeenCalledWith(INCOME, START, 'debit', -50_000_000);
  });

  it('muestra el retiro en rojo y lo edita con su signo', async () => {
    const user = userEvent.setup();
    const { cell } = renderCell({ allowNegative: true, cents: -50_000_000 });
    expect(cell()).toHaveTextContent(formatCop(-50_000_000));
    expect(cell().querySelector('span')).toHaveClass('text-destructive');
    await user.click(cell());
    const input = within(cell()).getByLabelText('Monto');
    expect(input).toHaveValue('-500000');
    expect(input).toHaveAttribute('inputmode', 'text');
  });

  it('sin allowNegative, "-" no abre la edición', async () => {
    const user = userEvent.setup();
    const { cell } = renderCell();
    cell().focus();
    await user.keyboard('-');
    expect(within(cell()).queryByLabelText('Monto')).toBeNull();
  });
});
