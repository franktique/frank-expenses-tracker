import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CategoryOrderInput } from '../category-order-input';

const mockToast = jest.fn();
jest.mock('@/components/ui/use-toast', () => ({
  useToast: () => ({ toast: mockToast }),
}));

const setup = (sort_order?: number) => {
  const onSaved = jest.fn();
  render(
    <CategoryOrderInput
      category={{ id: 'cat-1', name: 'Mercado', sort_order }}
      onSaved={onSaved}
    />
  );
  return { onSaved, input: screen.getByLabelText('Orden de Mercado') };
};

describe('CategoryOrderInput', () => {
  const mockFetch = jest.fn();
  const originalFetch = global.fetch;

  beforeEach(() => {
    mockToast.mockReset();
    mockFetch.mockReset().mockResolvedValue({ ok: true });
    global.fetch = mockFetch;
  });
  afterAll(() => {
    global.fetch = originalFetch;
  });

  it('shows 50 when the category has no order', () => {
    expect(setup().input).toHaveValue(50);
  });

  it('saves once with Enter and refreshes', async () => {
    const { input, onSaved } = setup(50);
    await userEvent.clear(input);
    await userEvent.type(input, '5{Enter}');
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(mockFetch.mock.calls).toEqual([
      [
        '/api/categories/cat-1',
        {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: '{"sort_order":5}',
        },
      ],
    ]);
    expect(input).toHaveValue(5);
  });

  it('does not save an unchanged value', async () => {
    const { input } = setup(20);
    await userEvent.click(input);
    await userEvent.tab();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it.each(['1000', '-1'])('rejects %s and restores the value', async (text) => {
    const { input } = setup(20);
    await userEvent.clear(input);
    await userEvent.type(input, text);
    await userEvent.tab();
    expect(mockFetch).not.toHaveBeenCalled();
    expect(input).toHaveValue(20);
    expect(mockToast).toHaveBeenCalledWith({
      title: 'Error',
      description: 'El orden debe ser un número entero entre 0 y 999',
      variant: 'destructive',
    });
  });

  it('restores the value and shows the server error', async () => {
    mockFetch.mockResolvedValue({
      ok: false,
      json: async () => ({ error: 'sin conexión' }),
    });
    const { input, onSaved } = setup(20);
    await userEvent.clear(input);
    await userEvent.type(input, '5{Enter}');
    await waitFor(() => expect(input).toHaveValue(20));
    expect(onSaved).not.toHaveBeenCalled();
    expect(mockToast).toHaveBeenCalledWith({
      title: 'Error',
      description: 'sin conexión',
      variant: 'destructive',
    });
  });
});
