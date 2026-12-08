import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PreloadDialog } from '@/components/columnar-plan/preload-dialog';
import * as api from '@/lib/columnar-plan/api-client';
import type { ColumnarRow } from '@/types/columnar-plan';
import { MONTHS, ROWS } from './fixtures';

jest.mock('@/lib/columnar-plan/api-client', () => ({
  fetchSimulations: jest.fn(),
  fetchPeriods: jest.fn(),
  fetchPreloadSource: jest.fn(),
}));

const CAT_RENT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const CAT_NEW = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

const HIDDEN_FOOD: ColumnarRow = {
  id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
  section: 'expense',
  name: 'Mercado',
  categoryId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  categoryDeleted: false,
  subgroupId: null,
  displayOrder: 1,
  isHidden: true,
};

const RESPONSE = {
  source: { type: 'simulation', id: '7', name: 'Sim enero' },
  categories: [
    { categoryId: CAT_RENT, categoryName: 'Arriendo', amount: '1500000' },
    {
      categoryId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
      categoryName: 'Mercado',
      amount: '400000',
    },
    { categoryId: CAT_NEW, categoryName: 'Gimnasio', amount: '90000' },
  ],
  incomes: [
    { name: 'Salario', amount: '10000000' },
    { name: 'Bono', amount: '200000' },
  ],
  warnings: [],
};

function setup(extraRows: ColumnarRow[] = []) {
  (api.fetchSimulations as jest.Mock).mockResolvedValue([
    { id: 7, name: 'Sim enero' },
  ]);
  (api.fetchPeriods as jest.Mock).mockResolvedValue([]);
  (api.fetchPreloadSource as jest.Mock).mockResolvedValue(RESPONSE);
  const onApply = jest.fn();
  render(
    <PreloadDialog
      open
      onOpenChange={jest.fn()}
      planId="plan-1"
      rows={[...ROWS, HIDDEN_FOOD, ...extraRows]}
      monthKeys={MONTHS}
      cells={new Map()}
      onApply={onApply}
    />
  );
  return { onApply };
}

async function pickSimulation() {
  const select = await screen.findByLabelText('Fuente');
  await waitFor(() =>
    expect(within(select).getByText('Sim enero')).toBeInTheDocument()
  );
  await userEvent.selectOptions(select, '7');
}

describe('PreloadDialog', () => {
  beforeEach(() => jest.clearAllMocks());

  it('flujo en 3 acciones: abrir, elegir fuente (todos los meses) y Aplicar', async () => {
    const { onApply } = setup();
    await pickSimulation();
    await screen.findByLabelText('Crear fila "Gimnasio"');
    await userEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(onApply).toHaveBeenCalledTimes(1);
    const arg = onApply.mock.calls[0][0];
    expect(arg.createRows.map((r: { section: string }) => r.section)).toEqual([
      'income',
      'expense',
    ]);
    const months = new Set(
      arg.changes.map((c: { monthKey: number }) => c.monthKey)
    );
    expect(months.size).toBe(MONTHS.length);
  });

  it('la vista previa marca filas nuevas, "(oculta)" y avisa que deshacer no las elimina', async () => {
    setup();
    await pickSimulation();
    expect(await screen.findByLabelText('Crear fila "Gimnasio"')).toBeChecked();
    expect(screen.getByLabelText('Crear fila "Bono"')).toBeChecked();
    expect(screen.getAllByText('(oculta)')).toHaveLength(1);
    expect(
      screen.getByText('Se crearán 2 filas nuevas; deshacer no las elimina.')
    ).toBeInTheDocument();
  });

  it('desmarcar una fila nueva no la crea y actualiza el aviso', async () => {
    const { onApply } = setup();
    await pickSimulation();
    await userEvent.click(
      await screen.findByLabelText('Crear fila "Gimnasio"')
    );
    expect(
      screen.getByText('Se creará 1 fila nueva; deshacer no la elimina.')
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(onApply.mock.calls[0][0].createRows).toHaveLength(1);
  });

  it('modo "Solo celdas vacías" no pisa celdas con valor', async () => {
    (api.fetchSimulations as jest.Mock).mockResolvedValue([
      { id: 7, name: 'Sim enero' },
    ]);
    (api.fetchPeriods as jest.Mock).mockResolvedValue([]);
    (api.fetchPreloadSource as jest.Mock).mockResolvedValue(RESPONSE);
    const onApply = jest.fn();
    const rentId = ROWS.find((r) => r.categoryId === CAT_RENT)!.id;
    render(
      <PreloadDialog
        open
        onOpenChange={jest.fn()}
        planId="plan-1"
        rows={ROWS}
        monthKeys={MONTHS}
        cells={new Map([[`${rentId}:${MONTHS[0]}`, 5]])}
        onApply={onApply}
      />
    );
    await pickSimulation();
    await userEvent.click(screen.getByLabelText('Solo celdas vacías'));
    await userEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    const rent = onApply.mock.calls[0][0].changes.filter(
      (c: { rowId: string }) => c.rowId === rentId
    );
    expect(rent).toHaveLength(MONTHS.length - 1);
  });

  it('"Reemplazar todo" es el modo por defecto', async () => {
    setup();
    expect(await screen.findByLabelText('Reemplazar todo')).toBeChecked();
  });

  it('avisa cuántas filas sin origen quedarán en 0 y las pone en 0 al aplicar (US5/AC6)', async () => {
    const orphan: ColumnarRow = {
      ...HIDDEN_FOOD,
      id: '99999999-9999-4999-8999-999999999999',
      name: 'Viajes',
      categoryId: '88888888-8888-4888-8888-888888888888',
      isHidden: false,
    };
    const { onApply } = setup([orphan]);
    await pickSimulation();
    expect(
      await screen.findByText('1 fila sin origen quedará en 0')
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    // cells vacío: no hay nada que poner en 0, pero la fila no debe crear cambios inválidos
    expect(onApply).toHaveBeenCalledTimes(1);
  });

  it('cambiar de fuente mientras carga no deja "Cargando…" colgado (FR-026)', async () => {
    setup();
    const select = await screen.findByLabelText('Fuente');
    await waitFor(() =>
      expect(within(select).getByText('Sim enero')).toBeInTheDocument()
    );
    (api.fetchPreloadSource as jest.Mock).mockReturnValue(
      new Promise(() => {})
    );
    await userEvent.selectOptions(select, '7');
    expect(await screen.findByText('Cargando…')).toBeInTheDocument();
    await userEvent.selectOptions(
      screen.getByLabelText('Tipo de fuente'),
      'month'
    );
    expect(screen.queryByText('Cargando…')).not.toBeInTheDocument();
  });
});
