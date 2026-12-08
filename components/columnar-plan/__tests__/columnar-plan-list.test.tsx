import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ColumnarPlanList } from '@/components/columnar-plan/columnar-plan-list';
import * as api from '@/lib/columnar-plan/api-client';
import type { ColumnarPlanSummary } from '@/types/columnar-plan';

jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ href, children, ...rest }: any) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

jest.mock('@/lib/columnar-plan/api-client', () => {
  class ApiError extends Error {
    constructor(
      message: string,
      readonly status: number,
      readonly code: string,
      readonly field?: string
    ) {
      super(message);
    }
  }
  return {
    ApiError,
    renamePlan: jest.fn(),
    duplicatePlan: jest.fn(),
    deletePlan: jest.fn(),
  };
});

const PLANS: ColumnarPlanSummary[] = [
  {
    id: 'p1',
    name: 'Proyección 2027',
    startMonthKey: 2027 * 12,
    monthCount: 12,
    updatedAt: '2026-12-08T10:00:00Z',
  },
  {
    id: 'p2',
    name: 'Otro plan',
    startMonthKey: 2028 * 12,
    monthCount: 6,
    updatedAt: '2026-12-01T10:00:00Z',
  },
];

function setup(plans = PLANS) {
  const props = {
    plans,
    onCreate: jest.fn(),
    onChanged: jest.fn(),
    onOpenPlan: jest.fn(),
  };
  render(<ColumnarPlanList {...props} />);
  return props;
}

const apiMock = api as unknown as Record<string, jest.Mock>;
const { ApiError } = api as unknown as {
  ApiError: new (m: string, s: number, c: string, f?: string) => Error;
};

beforeEach(() => jest.clearAllMocks());

describe('ColumnarPlanList', () => {
  it('estado vacío con botón "Crear plan"', async () => {
    const props = setup([]);
    await userEvent.click(screen.getByRole('button', { name: 'Crear plan' }));
    expect(props.onCreate).toHaveBeenCalled();
  });

  it('muestra rango y última modificación', () => {
    setup();
    expect(screen.getByText(/ene 2027 – dic 2027/)).toBeInTheDocument();
    expect(screen.getAllByText(/Modificado/).length).toBe(2);
  });

  it('renombra un plan', async () => {
    apiMock.renamePlan.mockResolvedValue({});
    const props = setup();
    await userEvent.click(
      screen.getByRole('button', { name: 'Renombrar Proyección 2027' })
    );
    const input = screen.getByLabelText('Nombre del plan');
    await userEvent.clear(input);
    await userEvent.type(input, 'Plan nuevo');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    await waitFor(() =>
      expect(apiMock.renamePlan).toHaveBeenCalledWith('p1', 'Plan nuevo')
    );
    expect(props.onChanged).toHaveBeenCalled();
  });

  it('nombre vacío o repetido muestra el error en el mismo campo', async () => {
    apiMock.renamePlan.mockRejectedValue(
      new ApiError(
        'Ya existe un plan con ese nombre',
        409,
        'NAME_TAKEN',
        'name'
      )
    );
    const props = setup();
    await userEvent.click(
      screen.getByRole('button', { name: 'Renombrar Proyección 2027' })
    );
    const input = screen.getByLabelText('Nombre del plan');
    await userEvent.clear(input);
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(screen.getByRole('alert')).toHaveTextContent(/obligatorio|vacío/i);
    expect(apiMock.renamePlan).not.toHaveBeenCalled();

    await userEvent.type(input, 'Otro plan');
    await userEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Ya existe un plan con ese nombre');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(props.onChanged).not.toHaveBeenCalled();
    // El diálogo sigue abierto para corregir.
    expect(screen.getByLabelText('Nombre del plan')).toBeInTheDocument();
  });

  it('duplica con el nombre propuesto por el servidor', async () => {
    apiMock.duplicatePlan.mockResolvedValue({ plan: { id: 'p3' } });
    const props = setup();
    await userEvent.click(
      screen.getByRole('button', { name: 'Duplicar Proyección 2027' })
    );
    await waitFor(() =>
      expect(apiMock.duplicatePlan).toHaveBeenCalledWith('p1', undefined)
    );
    expect(props.onChanged).toHaveBeenCalled();
  });

  it('"Crear escenario" pide un nombre (propuesto) y abre la copia', async () => {
    apiMock.duplicatePlan.mockResolvedValue({ plan: { id: 'p9' } });
    const props = setup();
    await userEvent.click(
      screen.getByRole('button', { name: 'Crear escenario de Proyección 2027' })
    );
    const input = screen.getByLabelText('Nombre del escenario');
    expect(input).toHaveValue('Proyección 2027 (copia)');
    await userEvent.clear(input);
    await userEvent.type(input, 'Optimista');
    await userEvent.click(
      screen.getByRole('button', { name: 'Crear escenario' })
    );
    await waitFor(() =>
      expect(apiMock.duplicatePlan).toHaveBeenCalledWith('p1', 'Optimista')
    );
    expect(props.onChanged).toHaveBeenCalled();
    expect(props.onOpenPlan).toHaveBeenCalledWith('p9');
  });

  it('"Crear escenario" muestra NAME_TAKEN en el campo', async () => {
    apiMock.duplicatePlan.mockRejectedValue(
      new ApiError(
        'Ya existe un plan con ese nombre',
        409,
        'NAME_TAKEN',
        'name'
      )
    );
    setup();
    await userEvent.click(
      screen.getByRole('button', { name: 'Crear escenario de Proyección 2027' })
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Crear escenario' })
    );
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ya existe un plan con ese nombre'
    );
  });

  it('elimina solo tras confirmar', async () => {
    apiMock.deletePlan.mockResolvedValue({ success: true });
    const props = setup();
    await userEvent.click(
      screen.getByRole('button', { name: 'Eliminar Proyección 2027' })
    );
    expect(apiMock.deletePlan).not.toHaveBeenCalled();
    const dialog = screen.getByRole('alertdialog');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Eliminar' })
    );
    await waitFor(() => expect(apiMock.deletePlan).toHaveBeenCalledWith('p1'));
    expect(props.onChanged).toHaveBeenCalled();
  });

  it('cancelar la confirmación no elimina', async () => {
    setup();
    await userEvent.click(
      screen.getByRole('button', { name: 'Eliminar Proyección 2027' })
    );
    await userEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    expect(apiMock.deletePlan).not.toHaveBeenCalled();
  });
});
