import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CreditCardsView } from '@/components/credit-cards-view';

const mockToast = jest.fn();
jest.mock('@/components/ui/use-toast', () => ({
  useToast: () => ({ toast: mockToast }),
}));
jest.mock('@/context/budget-context', () => ({
  useBudget: () => ({ activePeriod: null }),
}));

const fetchMock = global.fetch as jest.Mock;

const CARD = {
  id: '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b',
  bank_name: 'Nu',
  franchise: 'mastercard',
  last_four_digits: '1111',
  is_active: true,
  cutoff_day: 18,
  credit_limit: 10_000_000,
  created_at: '2026-11-01T00:00:00.000Z',
  updated_at: '2026-11-01T00:00:00.000Z',
};

const ok = (body: unknown) => ({
  ok: true,
  status: 200,
  json: async () => body,
});

beforeEach(() => {
  mockToast.mockReset();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    if (url === '/api/credit-cards' && !init?.method) {
      return ok({ credit_cards: [CARD], total_count: 1 });
    }
    return ok(CARD);
  });
});

const writes = () =>
  fetchMock.mock.calls.filter(([, init]) => init?.method === 'PUT');

async function openEdit() {
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Editar' }));
  return user;
}

describe('CreditCardsView limit field', () => {
  it('shows the limit the debt view saved when editing a card', async () => {
    render(<CreditCardsView />);

    await openEdit();

    expect(screen.getByLabelText('Cupo total (opcional)')).toHaveValue(
      '10.000.000'
    );
  });

  it('sends the typed limit as an integer', async () => {
    render(<CreditCardsView />);
    const user = await openEdit();
    const field = screen.getByLabelText('Cupo total (opcional)');

    await user.clear(field);
    await user.type(field, '12.500.000');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(writes()[0][0]).toBe(`/api/credit-cards/${CARD.id}`);
    expect(JSON.parse(writes()[0][1].body)).toEqual({
      bank_name: 'Nu',
      franchise: 'mastercard',
      last_four_digits: '1111',
      is_active: true,
      cutoff_day: 18,
      credit_limit: 12_500_000,
    });
  });

  it('sends credit_limit null when the field is emptied', async () => {
    render(<CreditCardsView />);
    const user = await openEdit();

    await user.clear(screen.getByLabelText('Cupo total (opcional)'));
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(writes()).toHaveLength(1));
    expect(JSON.parse(writes()[0][1].body)).toEqual({
      bank_name: 'Nu',
      franchise: 'mastercard',
      last_four_digits: '1111',
      is_active: true,
      cutoff_day: 18,
      credit_limit: null,
    });
  });

  it.each([
    ['-5', 'El cupo no puede ser negativo'],
    ['1,5', 'El cupo debe ser un número entero'],
    ['abc', 'El cupo debe ser un número entero'],
  ])(
    'rejects %j with the same message and sends nothing',
    async (value, message) => {
      render(<CreditCardsView />);
      const user = await openEdit();
      const field = screen.getByLabelText('Cupo total (opcional)');

      await user.clear(field);
      await user.type(field, value);
      await user.click(screen.getByRole('button', { name: 'Guardar' }));

      expect(await screen.findByText(message)).toBeInTheDocument();
      expect(writes()).toHaveLength(0);
    }
  );

  it('offers the optional field in the new card form too', async () => {
    render(<CreditCardsView />);
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole('button', { name: /Nueva Tarjeta/ })
    );

    expect(screen.getByLabelText('Cupo total (opcional)')).toHaveValue('');
  });
});
