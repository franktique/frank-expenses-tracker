import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SavingBalancesPanel } from '@/components/columnar-plan/saving-balances-panel';
import { formatCop } from '@/lib/columnar-plan/money';
import type { ColumnarRow } from '@/types/columnar-plan';
import { ROWS, SAVING, START } from './fixtures';

const saving = ROWS.find((r) => r.id === SAVING)!;
const rows: ColumnarRow[] = [
  ...ROWS.filter((r) => r.id !== SAVING),
  { ...saving, initialBalance: '1000000.00' },
  {
    ...saving,
    id: 's2',
    name: 'Viaje',
    displayOrder: 1,
    initialBalance: '500000.00',
  },
  {
    ...saving,
    id: 's3',
    name: 'Oculto',
    displayOrder: 2,
    isHidden: true,
    initialBalance: '7.00',
  },
];

function setup(initialOpen: boolean, list = rows) {
  const onSetBalance = jest.fn();
  const onOpenChange = jest.fn();
  function Harness() {
    const [open, setOpen] = useState(initialOpen);
    return (
      <SavingBalancesPanel
        rows={list}
        startMonthKey={START}
        open={open}
        onOpenChange={(next) => {
          onOpenChange(next);
          setOpen(next);
        }}
        onSetBalance={onSetBalance}
      />
    );
  }
  render(<Harness />);
  return { onSetBalance, onOpenChange, user: userEvent.setup() };
}

const trigger = () =>
  screen.getByRole('button', {
    name: /Saldos iniciales de ahorros \(antes de ene 2027\)/,
  });

describe('SavingBalancesPanel', () => {
  it('plegado muestra solo la suma de filas visibles; se despliega y se oculta', async () => {
    const { user, onOpenChange } = setup(false);
    expect(screen.getByTestId('saving-balances-total').textContent).toBe(
      formatCop(1_500_000_00)
    );
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);

    await user.click(trigger());
    expect(onOpenChange).toHaveBeenLastCalledWith(true);
    expect(
      screen
        .getAllByRole('textbox')
        .map((el) => [el.getAttribute('aria-label'), el.getAttribute('value')])
    ).toEqual([
      ['Saldo inicial de Fondo de emergencia', '1000000'],
      ['Saldo inicial de Viaje', '500000'],
    ]);

    await user.click(trigger());
    expect(onOpenChange).toHaveBeenLastCalledWith(false);
    expect(screen.queryAllByRole('textbox')).toHaveLength(0);
  });

  it('guarda en centavos la fila editada al pulsar Enter', async () => {
    const { user, onSetBalance } = setup(true);
    const input = screen.getByLabelText('Saldo inicial de Viaje');
    await user.clear(input);
    await user.type(input, '2.500.000{Enter}');
    expect(onSetBalance.mock.calls).toEqual([['s2', 2_500_000_00]]);
  });

  it('un monto inválido muestra el error y no se guarda; Escape lo descarta', async () => {
    const { user, onSetBalance } = setup(true);
    const input = screen.getByLabelText('Saldo inicial de Viaje');
    await user.clear(input);
    await user.type(input, 'abc');
    await user.tab();
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(input).toHaveAttribute('aria-invalid', 'true');

    await user.type(input, '{Escape}');
    expect(input).toHaveValue('500000');
    expect(screen.queryAllByRole('alert')).toHaveLength(0);
    expect(onSetBalance).not.toHaveBeenCalled();
  });

  it('sin filas de ahorro explica cómo agregarlas', () => {
    setup(
      true,
      ROWS.filter((r) => r.section !== 'saving')
    );
    expect(
      screen.getByText(
        'Agrega una fila de Ahorros en «Gestionar filas» para ponerle saldo inicial.'
      )
    ).toBeInTheDocument();
  });
});
