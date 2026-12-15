import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ProjectionEditor } from '../projection-editor';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

const text = (id: string) => screen.getByTestId(id).textContent;
const amounts = (i: number) => ({
  monthly: text(`bp-stream-${i}-monthly`),
  weekly: text(`bp-stream-${i}-weekly`),
  daily: text(`bp-stream-${i}-daily`),
  hourly: text(`bp-stream-${i}-hourly`),
});
const totals = () => ({
  monthly: text('bp-totals-monthly'),
  weekly: text('bp-totals-weekly'),
  daily: text('bp-totals-daily'),
  hourly: text('bp-totals-hourly'),
});

type User = ReturnType<typeof userEvent.setup>;

async function setup() {
  const user = userEvent.setup();
  render(<ProjectionEditor />);
  await user.type(screen.getByTestId('bp-target'), '10.000.000');
  await user.click(screen.getByTestId('bp-add-stream'));
  return user;
}

async function setField(user: User, id: string, value: string) {
  const field = screen.getByTestId(id);
  await user.clear(field);
  await user.type(field, value);
}

const SHARED = {
  monthly: '$ 5.000.000',
  weekly: '$ 1.250.000',
  daily: '$ 250.000',
  hourly: '$ 31.250',
};
const TOTALS = {
  monthly: '$ 10.000.000',
  weekly: '$ 2.500.000',
  daily: '$ 500.000',
  hourly: '$ 62.500',
};

describe('Per-stream work calendar', () => {
  it('starts off, without day or hour fields', async () => {
    await setup();
    expect(screen.getByTestId('bp-stream-0-own-calendar')).not.toBeChecked();
    expect(screen.queryByTestId('bp-stream-0-days')).not.toBeInTheDocument();
    expect(screen.queryByTestId('bp-stream-0-hours')).not.toBeInTheDocument();
  });

  it('shows days and hours together, prefilled from the shared calendar', async () => {
    const user = await setup();
    await user.click(screen.getByTestId('bp-stream-0-own-calendar'));

    expect(screen.getByTestId('bp-stream-0-days')).toHaveValue('5');
    expect(screen.getByTestId('bp-stream-0-hours')).toHaveValue('8');
    expect(screen.queryByTestId('bp-stream-0-weeks')).not.toBeInTheDocument();
    expect(amounts(0)).toEqual(SHARED);
  });

  it('changes only that row daily and hourly; weekly and totals stay', async () => {
    const user = await setup();
    await user.click(screen.getByTestId('bp-stream-0-own-calendar'));
    await setField(user, 'bp-stream-0-days', '2,5');
    await setField(user, 'bp-stream-0-hours', '5');

    expect(amounts(0)).toEqual({
      monthly: '$ 5.000.000',
      weekly: '$ 1.250.000',
      daily: '$ 500.000',
      hourly: '$ 100.000',
    });
    expect(amounts(1)).toEqual(SHARED);
    expect(totals()).toEqual(TOTALS);
  });

  it('restores the shared-calendar values when switched off', async () => {
    const user = await setup();
    await user.click(screen.getByTestId('bp-stream-0-own-calendar'));
    await setField(user, 'bp-stream-0-days', '2');
    await setField(user, 'bp-stream-0-hours', '4');
    expect(amounts(0).daily).toBe('$ 625.000');
    expect(amounts(0).hourly).toBe('$ 156.250');

    await user.click(screen.getByTestId('bp-stream-0-own-calendar'));

    expect(screen.queryByTestId('bp-stream-0-days')).not.toBeInTheDocument();
    expect(amounts(0)).toEqual(SHARED);
    expect(totals()).toEqual(TOTALS);
  });

  it('hides only the daily and hourly of a row with an invalid own calendar', async () => {
    const user = await setup();
    await user.click(screen.getByTestId('bp-stream-0-own-calendar'));
    await setField(user, 'bp-stream-0-days', '8');

    expect(screen.getByTestId('bp-stream-0-days-error')).toHaveTextContent(
      'Debe estar entre 1 y 7'
    );
    expect(screen.queryByTestId('bp-stream-0-hours-error')).toBeNull();
    expect(amounts(0)).toEqual({
      monthly: '$ 5.000.000',
      weekly: '$ 1.250.000',
      daily: '—',
      hourly: '—',
    });
    expect(amounts(1)).toEqual(SHARED);
    expect(totals()).toEqual(TOTALS);
  });

  it('flags hours out of 1–24 and more than two decimals inline', async () => {
    const user = await setup();
    await user.click(screen.getByTestId('bp-stream-0-own-calendar'));
    await setField(user, 'bp-stream-0-hours', '25');
    expect(screen.getByTestId('bp-stream-0-hours-error')).toHaveTextContent(
      'Debe estar entre 1 y 24'
    );

    await setField(user, 'bp-stream-0-hours', '7,555');
    expect(screen.getByTestId('bp-stream-0-hours-error')).toHaveTextContent(
      'Usa máximo dos decimales'
    );
    expect(amounts(0).daily).toBe('$ 250.000');
    expect(amounts(0).hourly).toBe('—');
  });

  it('accepts decimals up to two in both own fields', async () => {
    const user = await setup();
    await user.click(screen.getByTestId('bp-stream-0-own-calendar'));
    await setField(user, 'bp-stream-0-days', '2,5');
    await setField(user, 'bp-stream-0-hours', '7,5');

    expect(screen.queryByTestId('bp-stream-0-days-error')).toBeNull();
    expect(screen.queryByTestId('bp-stream-0-hours-error')).toBeNull();
    expect(amounts(0).daily).toBe('$ 500.000');
    expect(amounts(0).hourly).toBe('$ 66.667');
  });
});
