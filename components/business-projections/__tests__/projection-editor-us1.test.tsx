import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ProjectionEditor } from '../projection-editor';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

const totals = () => ({
  monthly: screen.getByTestId('bp-totals-monthly').textContent,
  weekly: screen.getByTestId('bp-totals-weekly').textContent,
  daily: screen.getByTestId('bp-totals-daily').textContent,
  hourly: screen.getByTestId('bp-totals-hourly').textContent,
});

const EMPTY = { monthly: '—', weekly: '—', daily: '—', hourly: '—' };

async function typeTarget(text: string) {
  const user = userEvent.setup();
  await user.type(screen.getByTestId('bp-target'), text);
  return user;
}

describe('ProjectionEditor (breakdown)', () => {
  it('shows dashes and no error for an untouched empty target', () => {
    render(<ProjectionEditor />);
    expect(totals()).toEqual(EMPTY);
    expect(screen.queryByTestId('bp-target-error')).not.toBeInTheDocument();
  });

  it('breaks a valid target into weekly, daily and hourly amounts', async () => {
    render(<ProjectionEditor />);
    await typeTarget('10.000.000');
    expect(totals()).toEqual({
      monthly: '$ 10.000.000',
      weekly: '$ 2.500.000',
      daily: '$ 500.000',
      hourly: '$ 62.500',
    });
    expect(screen.queryByTestId('bp-target-error')).not.toBeInTheDocument();
  });

  it('changing days recomputes daily and hourly, not weekly', async () => {
    render(<ProjectionEditor />);
    const user = await typeTarget('10.000.000');
    const days = screen.getByTestId('bp-days');
    await user.clear(days);
    await user.type(days, '6');
    expect(totals()).toEqual({
      monthly: '$ 10.000.000',
      weekly: '$ 2.500.000',
      daily: '$ 416.667',
      hourly: '$ 52.083',
    });
  });

  it('changing hours only changes the hourly amount', async () => {
    render(<ProjectionEditor />);
    const user = await typeTarget('10.000.000');
    const hours = screen.getByTestId('bp-hours');
    await user.clear(hours);
    await user.type(hours, '10');
    expect(totals()).toEqual({
      monthly: '$ 10.000.000',
      weekly: '$ 2.500.000',
      daily: '$ 500.000',
      hourly: '$ 50.000',
    });
  });

  it.each([
    ['10,000,000', 'Escribe la meta en pesos, sin centavos (ej. 10.000.000)'],
    ['1.5', 'Escribe la meta en pesos, sin centavos (ej. 10.000.000)'],
    ['0', 'La meta debe ser mayor que 0 y como máximo 1.000.000.000.000'],
  ])('rejects %s with its message and no amounts', async (text, message) => {
    render(<ProjectionEditor />);
    await typeTarget(text);
    expect(screen.getByTestId('bp-target-error')).toHaveTextContent(message);
    expect(screen.getByTestId('bp-target')).toHaveAttribute(
      'aria-invalid',
      'true'
    );
    expect(screen.getByTestId('bp-target')).toHaveAttribute(
      'aria-describedby',
      'bp-target-error'
    );
    expect(totals()).toEqual(EMPTY);
  });

  it('reformats a valid target on blur', async () => {
    render(<ProjectionEditor />);
    const user = await typeTarget('10000000');
    await user.tab();
    expect(screen.getByTestId('bp-target')).toHaveValue('$ 10.000.000');
  });

  it('keeps an invalid target as typed on blur', async () => {
    render(<ProjectionEditor />);
    const user = await typeTarget('1.5');
    await user.tab();
    expect(screen.getByTestId('bp-target')).toHaveValue('1.5');
  });

  it('shows an inline error for an out-of-range calendar value', async () => {
    render(<ProjectionEditor />);
    const user = userEvent.setup();
    const days = screen.getByTestId('bp-days');
    await user.clear(days);
    await user.type(days, '9');
    expect(screen.getByTestId('bp-days-error')).toHaveTextContent(
      'Debe estar entre 1 y 7'
    );
  });
});
