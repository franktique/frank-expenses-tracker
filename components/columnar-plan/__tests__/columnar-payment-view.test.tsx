import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ColumnarToolbar } from '@/components/columnar-plan/columnar-toolbar';
import type { PaymentView } from '@/types/columnar-plan';
import { MONTHS } from './fixtures';

const base = {
  name: 'Plan',
  initialBalanceCents: 0,
  startMonthKey: MONTHS[0],
  monthCount: MONTHS.length,
  firstNegativeMonthKey: null,
  saveStatus: 'idle' as const,
  onSetInitialBalance: jest.fn(),
  onAddMonth: jest.fn(),
  onPrependMonth: jest.fn(),
  onAddYear: jest.fn(),
  onDeleteMonth: jest.fn(),
  onJumpToMonth: jest.fn(),
};

function setup(paymentView?: PaymentView) {
  const onPaymentViewChange = jest.fn();
  const onUndo = jest.fn();
  const onRedo = jest.fn();
  render(
    <ColumnarToolbar
      {...base}
      paymentView={paymentView}
      onPaymentViewChange={onPaymentViewChange}
      onUndo={onUndo}
      onRedo={onRedo}
    />
  );
  return { onPaymentViewChange, onUndo, onRedo };
}

const debitCredit = () => screen.getByRole('radio', { name: 'Débito/Crédito' });
const totalOnly = () => screen.getByRole('radio', { name: 'Solo total' });

describe('Selector de vista de pagos', () => {
  it('arranca en "Débito/Crédito" con aria-pressed', () => {
    setup();
    expect(screen.getByTestId('payment-view-toggle')).toBeInTheDocument();
    expect(debitCredit()).toHaveAttribute('aria-pressed', 'true');
    expect(totalOnly()).toHaveAttribute('aria-pressed', 'false');
  });

  it('un paymentView guardado como total abre en "Solo total"', () => {
    setup('total');
    expect(debitCredit()).toHaveAttribute('aria-pressed', 'false');
    expect(totalOnly()).toHaveAttribute('aria-pressed', 'true');
  });

  it('cambiar de vista llama al setter una vez y no crea pasos de deshacer', async () => {
    const { onPaymentViewChange, onUndo, onRedo } = setup();
    await userEvent.click(totalOnly());
    expect(onPaymentViewChange).toHaveBeenCalledTimes(1);
    expect(onPaymentViewChange).toHaveBeenCalledWith('total');
    expect(onUndo).not.toHaveBeenCalled();
    expect(onRedo).not.toHaveBeenCalled();
  });

  it('volver a pulsar la vista activa no la apaga', async () => {
    const { onPaymentViewChange } = setup('total');
    await userEvent.click(totalOnly());
    expect(onPaymentViewChange).not.toHaveBeenCalled();
  });

  it('desde "Solo total" vuelve a "split"', async () => {
    const { onPaymentViewChange } = setup('total');
    await userEvent.click(debitCredit());
    expect(onPaymentViewChange).toHaveBeenCalledTimes(1);
    expect(onPaymentViewChange).toHaveBeenCalledWith('split');
  });
});
