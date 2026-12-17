import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CardLimitEditor } from '../card-limit-editor';

const fetchMock = global.fetch as jest.Mock;
const CARD_ID = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b';

function setup(limit: number | null = null) {
  const onSaved = jest.fn();
  render(<CardLimitEditor cardId={CARD_ID} limit={limit} onSaved={onSaved} />);
  return { onSaved, user: userEvent.setup() };
}

const openEditor = (user: ReturnType<typeof userEvent.setup>) =>
  user.click(screen.getByRole('button', { name: 'Editar cupo' }));

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({
    ok: true,
    status: 200,
    json: async () => ({ id: CARD_ID, credit_limit: 10_000_000 }),
  });
});

describe('CardLimitEditor', () => {
  it('opens a numeric input labelled Cupo total from the pencil', async () => {
    const { user } = setup(5_000_000);

    await openEditor(user);

    const input = screen.getByLabelText('Cupo total');
    expect(input).toHaveAttribute('inputmode', 'numeric');
    expect(input).toHaveValue('5.000.000');
    expect(screen.getByRole('button', { name: 'Guardar' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Cancelar' })
    ).toBeInTheDocument();
  });

  it('saves with Enter through PUT /api/credit-cards/[id]', async () => {
    const { user, onSaved } = setup(null);
    await user.click(screen.getByRole('button', { name: 'Registrar cupo' }));

    await user.type(screen.getByLabelText('Cupo total'), '10000000{Enter}');

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(10_000_000));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(`/api/credit-cards/${CARD_ID}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ credit_limit: 10_000_000 }),
    });
    expect(screen.queryByLabelText('Cupo total')).not.toBeInTheDocument();
  });

  it('saves with the Guardar button', async () => {
    const { user, onSaved } = setup(null);
    await user.click(screen.getByRole('button', { name: 'Registrar cupo' }));

    await user.type(screen.getByLabelText('Cupo total'), '10.000.000');
    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(10_000_000));
    expect(fetchMock.mock.calls[0][1].body).toBe(
      JSON.stringify({ credit_limit: 10_000_000 })
    );
  });

  it('cancels with Esc without sending a request', async () => {
    const { user, onSaved } = setup(5_000_000);
    await openEditor(user);

    await user.type(screen.getByLabelText('Cupo total'), '9{Escape}');

    expect(screen.queryByLabelText('Cupo total')).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it('cancels with the Cancelar button without sending a request', async () => {
    const { user } = setup(5_000_000);
    await openEditor(user);

    await user.click(screen.getByRole('button', { name: 'Cancelar' }));

    expect(screen.queryByLabelText('Cupo total')).not.toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ['-5', 'El cupo no puede ser negativo'],
    ['1,5', 'El cupo debe ser un número entero'],
    ['abc', 'El cupo debe ser un número entero'],
  ])(
    'shows the error under the field and sends nothing for %j',
    async (value, message) => {
      const { user, onSaved } = setup(null);
      await user.click(screen.getByRole('button', { name: 'Registrar cupo' }));

      await user.type(screen.getByLabelText('Cupo total'), `${value}{Enter}`);

      expect(screen.getByRole('alert')).toHaveTextContent(message);
      expect(screen.getByLabelText('Cupo total')).toHaveAttribute(
        'aria-invalid',
        'true'
      );
      expect(fetchMock).not.toHaveBeenCalled();
      expect(onSaved).not.toHaveBeenCalled();
    }
  );

  it.each(['', '0'])('sends null when the value is %j', async (value) => {
    const { user, onSaved } = setup(5_000_000);
    await openEditor(user);
    const input = screen.getByLabelText('Cupo total');
    await user.clear(input);
    if (value) await user.type(input, value);

    await user.click(screen.getByRole('button', { name: 'Guardar' }));

    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(null));
    expect(fetchMock.mock.calls[0][1].body).toBe(
      JSON.stringify({ credit_limit: null })
    );
  });

  it('shows the server error and keeps the editor open when the save fails', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({
        code: 'missing_migration',
        error: 'Falta preparar el cupo y los extractos.',
      }),
    });
    const { user, onSaved } = setup(null);
    await user.click(screen.getByRole('button', { name: 'Registrar cupo' }));

    await user.type(screen.getByLabelText('Cupo total'), '1000{Enter}');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Falta preparar el cupo y los extractos.'
    );
    expect(onSaved).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Cupo total')).toBeInTheDocument();
  });

  it('shows the limit and the pencil when there is a limit, and a link when there is none', () => {
    const { unmount } = render(
      <CardLimitEditor
        cardId={CARD_ID}
        limit={10_000_000}
        onSaved={jest.fn()}
      />
    );
    expect(
      screen.getByText(/Cupo total\s+\$\s?10\.000\.000/)
    ).toBeInTheDocument();
    unmount();

    render(
      <CardLimitEditor cardId={CARD_ID} limit={null} onSaved={jest.fn()} />
    );
    expect(screen.getByText(/Sin cupo registrado/)).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Registrar cupo' })
    ).toBeInTheDocument();
  });
});
