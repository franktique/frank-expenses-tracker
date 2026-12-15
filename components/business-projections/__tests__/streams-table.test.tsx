import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ProjectionEditor } from '../projection-editor';

jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
}));

const text = (id: string) => screen.getByTestId(id).textContent;
const names = () =>
  screen
    .getAllByTestId(/^bp-stream-\d+-name$/)
    .map((input) => (input as HTMLInputElement).value);

const amounts = (i: number) => ({
  monthly: text(`bp-stream-${i}-monthly`),
  weekly: text(`bp-stream-${i}-weekly`),
  daily: text(`bp-stream-${i}-daily`),
  hourly: text(`bp-stream-${i}-hourly`),
});

async function setup(target = '10.000.000') {
  const user = userEvent.setup();
  render(<ProjectionEditor />);
  await user.type(screen.getByTestId('bp-target'), target);
  return user;
}

async function setPct(
  user: ReturnType<typeof userEvent.setup>,
  i: number,
  value: string
) {
  const field = screen.getByTestId(`bp-stream-${i}-pct`);
  await user.clear(field);
  await user.type(field, value);
}

describe('StreamsTable', () => {
  it('starts with one stream holding the whole target', async () => {
    await setup();
    expect(names()).toEqual(['Flujo 1']);
    expect(amounts(0)).toEqual({
      monthly: '$ 10.000.000',
      weekly: '$ 2.500.000',
      daily: '$ 500.000',
      hourly: '$ 62.500',
    });
    expect(screen.getByTestId('bp-stream-0-remove')).toBeDisabled();
    expect(screen.queryByTestId('bp-stream-0-pct')).not.toBeInTheDocument();
  });

  it('adds a stream and splits equally, then redistributes on remove', async () => {
    const user = await setup();
    await user.click(screen.getByTestId('bp-add-stream'));
    expect(names()).toEqual(['Flujo 1', 'Flujo 2']);
    for (const i of [0, 1]) {
      expect(amounts(i)).toEqual({
        monthly: '$ 5.000.000',
        weekly: '$ 1.250.000',
        daily: '$ 250.000',
        hourly: '$ 31.250',
      });
    }
    expect(text('bp-totals-monthly')).toBe('$ 10.000.000');
    expect(text('bp-totals-weekly')).toBe('$ 2.500.000');
    expect(text('bp-totals-daily')).toBe('$ 500.000');
    expect(text('bp-totals-hourly')).toBe('$ 62.500');

    await user.click(screen.getByTestId('bp-stream-0-remove'));
    expect(names()).toEqual(['Flujo 2']);
    expect(amounts(0).monthly).toBe('$ 10.000.000');
    expect(screen.getByTestId('bp-stream-0-remove')).toBeDisabled();
  });

  it('names a new stream with the smallest free number', async () => {
    const user = await setup();
    await user.click(screen.getByTestId('bp-add-stream'));
    await user.click(screen.getByTestId('bp-add-stream'));
    await user.click(screen.getByTestId('bp-stream-1-remove'));
    expect(names()).toEqual(['Flujo 1', 'Flujo 3']);
    await user.click(screen.getByTestId('bp-add-stream'));
    expect(names()).toEqual(['Flujo 1', 'Flujo 3', 'Flujo 2']);
  });

  it('splits three equal streams with exact rounded amounts', async () => {
    const user = await setup();
    await user.click(screen.getByTestId('bp-add-stream'));
    await user.click(screen.getByTestId('bp-add-stream'));
    for (const i of [0, 1, 2]) {
      expect(amounts(i)).toEqual({
        monthly: '$ 3.333.333',
        weekly: '$ 833.333',
        daily: '$ 166.667',
        hourly: '$ 20.833',
      });
    }
  });

  it('disables add at 20 streams and explains why', async () => {
    const user = await setup();
    for (let i = 1; i < 20; i += 1) {
      await user.click(screen.getByTestId('bp-add-stream'));
    }
    expect(names()).toHaveLength(20);
    expect(screen.getByTestId('bp-add-stream')).toBeDisabled();
    expect(screen.getByText('Máximo 20 flujos')).toBeInTheDocument();
    await user.click(screen.getByTestId('bp-stream-19-remove'));
    expect(screen.getByTestId('bp-add-stream')).toBeEnabled();
    expect(screen.queryByText('Máximo 20 flujos')).not.toBeInTheDocument();
  });

  it('pre-fills equal percentages when switching to percentage', async () => {
    const user = await setup();
    await user.click(screen.getByTestId('bp-add-stream'));
    await user.click(screen.getByTestId('bp-add-stream'));
    await user.click(screen.getByTestId('bp-split-percentage'));
    const pcts = [0, 1, 2].map(
      (i) =>
        (screen.getByTestId(`bp-stream-${i}-pct`) as HTMLInputElement).value
    );
    expect(pcts).toEqual(['33,33', '33,33', '33,34']);
    expect(amounts(0)).toEqual({
      monthly: '$ 3.333.000',
      weekly: '$ 833.250',
      daily: '$ 166.650',
      hourly: '$ 20.831',
    });
    expect(amounts(2).monthly).toBe('$ 3.334.000');
    expect(screen.queryByTestId('bp-split-incomplete')).not.toBeInTheDocument();
  });

  it('discards percentages when switching back to equal', async () => {
    const user = await setup();
    await user.click(screen.getByTestId('bp-add-stream'));
    await user.click(screen.getByTestId('bp-split-percentage'));
    await setPct(user, 0, '70');
    await user.click(screen.getByTestId('bp-split-equal'));
    expect(screen.queryByTestId('bp-stream-0-pct')).not.toBeInTheDocument();
    expect(amounts(0).monthly).toBe('$ 5.000.000');
    await user.click(screen.getByTestId('bp-split-percentage'));
    expect(
      (screen.getByTestId('bp-stream-0-pct') as HTMLInputElement).value
    ).toBe('50');
  });

  it('starts a stream added in percentage mode at 0 %', async () => {
    const user = await setup();
    await user.click(screen.getByTestId('bp-split-percentage'));
    await user.click(screen.getByTestId('bp-add-stream'));
    expect(
      (screen.getByTestId('bp-stream-1-pct') as HTMLInputElement).value
    ).toBe('0');
    expect(
      (screen.getByTestId('bp-stream-0-pct') as HTMLInputElement).value
    ).toBe('100');
    expect(screen.queryByTestId('bp-split-incomplete')).not.toBeInTheDocument();
    expect(amounts(1)).toEqual({
      monthly: '$ 0',
      weekly: '$ 0',
      daily: '$ 0',
      hourly: '$ 0',
    });
    expect(screen.getByTestId('bp-warning-zero-pct')).toBeInTheDocument();
  });

  it('shows what is missing or in excess and hides it within tolerance', async () => {
    const user = await setup();
    await user.click(screen.getByTestId('bp-add-stream'));
    await user.click(screen.getByTestId('bp-split-percentage'));
    await setPct(user, 0, '70');
    await setPct(user, 1, '20');
    expect(screen.getByTestId('bp-split-incomplete')).toHaveTextContent(
      'Reparto incompleto: falta 10 %'
    );
    expect(amounts(0)).toEqual({
      monthly: '$ 7.000.000',
      weekly: '$ 1.750.000',
      daily: '$ 350.000',
      hourly: '$ 43.750',
    });
    expect(amounts(1)).toEqual({
      monthly: '$ 2.000.000',
      weekly: '$ 500.000',
      daily: '$ 100.000',
      hourly: '$ 12.500',
    });
    expect(text('bp-totals-monthly')).toBe('$ 10.000.000');

    await setPct(user, 1, '35');
    expect(screen.getByTestId('bp-split-incomplete')).toHaveTextContent(
      'Reparto incompleto: sobra 5 %'
    );
    await setPct(user, 1, '29,99');
    expect(screen.queryByTestId('bp-split-incomplete')).not.toBeInTheDocument();
    await setPct(user, 1, '30,01');
    expect(screen.queryByTestId('bp-split-incomplete')).not.toBeInTheDocument();
    await setPct(user, 1, '29,98');
    expect(screen.getByTestId('bp-split-incomplete')).toHaveTextContent(
      'Reparto incompleto: falta 0,02 %'
    );
    await setPct(user, 1, '30,02');
    expect(screen.getByTestId('bp-split-incomplete')).toHaveTextContent(
      'Reparto incompleto: sobra 0,02 %'
    );
    await setPct(user, 1, '30');
    expect(screen.queryByTestId('bp-split-incomplete')).not.toBeInTheDocument();
  });

  it("hides a row's amounts when its percentage is empty or invalid", async () => {
    const user = await setup();
    await user.click(screen.getByTestId('bp-add-stream'));
    await user.click(screen.getByTestId('bp-split-percentage'));
    await user.clear(screen.getByTestId('bp-stream-1-pct'));
    expect(amounts(1)).toEqual({
      monthly: '—',
      weekly: '—',
      daily: '—',
      hourly: '—',
    });
    expect(screen.getByTestId('bp-stream-1-pct-error')).toHaveTextContent(
      'Ingresa el porcentaje'
    );
    expect(amounts(0).monthly).toBe('$ 5.000.000');
    await user.type(screen.getByTestId('bp-stream-1-pct'), '101');
    expect(screen.getByTestId('bp-stream-1-pct-error')).toHaveTextContent(
      'Debe estar entre 0 y 100'
    );
    expect(amounts(1).monthly).toBe('—');
    expect(screen.queryByTestId('bp-split-incomplete')).not.toBeInTheDocument();
  });

  it('warns about duplicate names without blocking and updates names everywhere', async () => {
    const user = await setup();
    await user.click(screen.getByTestId('bp-add-stream'));
    const second = screen.getByTestId('bp-stream-1-name');
    await user.clear(second);
    await user.type(second, 'flujo 1 ');
    expect(screen.getByTestId('bp-warning-duplicate-names')).toHaveTextContent(
      'Hay flujos con el mismo nombre'
    );
    expect(names()).toEqual(['Flujo 1', 'flujo 1 ']);
    await user.clear(second);
    await user.type(second, 'Tienda');
    expect(screen.queryByTestId('bp-warning-duplicate-names')).toBeNull();
    expect(names()).toEqual(['Flujo 1', 'Tienda']);
    expect(amounts(1).monthly).toBe('$ 5.000.000');
  });

  it('shows inline errors for an empty or too long stream name', async () => {
    const user = await setup();
    const name = screen.getByTestId('bp-stream-0-name');
    await user.clear(name);
    expect(screen.getByTestId('bp-stream-0-name-error')).toHaveTextContent(
      'Escribe un nombre'
    );
    await user.type(name, 'a'.repeat(61));
    expect(screen.getByTestId('bp-stream-0-name-error')).toHaveTextContent(
      'Máximo 60 caracteres'
    );
    expect(amounts(0).monthly).toBe('$ 10.000.000');
  });
});
