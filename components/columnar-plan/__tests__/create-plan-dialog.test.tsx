import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CreatePlanDialog } from '@/components/columnar-plan/create-plan-dialog';
import * as api from '@/lib/columnar-plan/api-client';

jest.mock('@/lib/columnar-plan/api-client', () => {
  class ApiError extends Error {
    constructor(
      message: string,
      readonly status: number,
      readonly code: string
    ) {
      super(message);
    }
  }
  return {
    ApiError,
    createPlan: jest.fn(),
    fetchSimulations: jest.fn(),
  };
});

beforeAll(() => {
  (global as { ResizeObserver?: unknown }).ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

function setup(open = true) {
  const props = {
    open,
    onOpenChange: jest.fn(),
    onCreated: jest.fn(),
  };
  const utils = render(<CreatePlanDialog {...props} />);
  return { ...props, ...utils, user: userEvent.setup() };
}

describe('CreatePlanDialog', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (api.fetchSimulations as jest.Mock).mockResolvedValue([
      { id: 7, name: 'Sim' },
    ]);
    (api.createPlan as jest.Mock).mockResolvedValue({
      plan: { id: 'new' },
      warnings: [],
    });
  });

  it('copiar estructura sin simulación elegida muestra error y no crea (T126)', async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText('Nombre'), 'Plan A');
    await user.click(
      screen.getByLabelText('Copiar estructura desde simulación')
    );
    await user.click(screen.getByRole('button', { name: 'Crear plan' }));
    expect(
      await screen.findByText('Elige una simulación de origen')
    ).toBeInTheDocument();
    expect(api.createPlan).not.toHaveBeenCalled();
  });

  it('un saldo inicial "-" se rechaza en lugar de convertirse en 0 (T126)', async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText('Nombre'), 'Plan A');
    await user.type(screen.getByLabelText('Saldo inicial (opcional)'), '-');
    await user.click(screen.getByRole('button', { name: 'Crear plan' }));
    expect(
      await screen.findByText('Ingresa un número válido')
    ).toBeInTheDocument();
    expect(api.createPlan).not.toHaveBeenCalled();
  });

  it('un saldo vacío sigue siendo 0', async () => {
    const { user, onCreated } = setup();
    await user.type(screen.getByLabelText('Nombre'), 'Plan A');
    await user.click(screen.getByRole('button', { name: 'Crear plan' }));
    expect(api.createPlan).toHaveBeenCalledWith(
      expect.objectContaining({ initialBalance: '0' })
    );
    await screen.findByRole('button', { name: 'Crear plan' });
    expect(onCreated).toHaveBeenCalledWith('new');
  });

  it('al reabrir el diálogo el formulario se reinicia (T126)', async () => {
    const { user, rerender, onOpenChange, onCreated } = setup();
    await user.type(screen.getByLabelText('Nombre'), 'Plan A');
    await user.type(screen.getByLabelText('Saldo inicial (opcional)'), '500');
    await user.click(
      screen.getByLabelText('Copiar estructura desde simulación')
    );
    const props = { open: false, onOpenChange, onCreated };
    rerender(<CreatePlanDialog {...props} />);
    rerender(<CreatePlanDialog {...props} open />);
    expect(screen.getByLabelText('Nombre')).toHaveValue('');
    expect(screen.getByLabelText('Saldo inicial (opcional)')).toHaveValue('');
    expect(
      screen.getByLabelText('Copiar estructura desde simulación')
    ).not.toBeChecked();
  });
});
