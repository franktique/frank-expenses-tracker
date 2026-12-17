import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PreloadDialog } from '@/components/columnar-plan/preload-dialog';
import * as api from '@/lib/columnar-plan/api-client';
import { cellKey } from '@/lib/columnar-plan/cell-key';
import { formatCop } from '@/lib/columnar-plan/money';
import type { ColumnarRow } from '@/types/columnar-plan';
import { INCOME, MONTHS, ROWS } from './fixtures';

jest.mock('@/lib/columnar-plan/api-client', () => ({
  fetchSimulations: jest.fn(),
  fetchPeriods: jest.fn(),
  fetchPreloadSource: jest.fn(),
}));

const CAT_RENT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const CAT_NEW = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const CAT_FOOD = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const PERIOD = { id: 'p-1', name: 'Enero', month: 0, year: 2027 };

const HIDDEN_FOOD: ColumnarRow = {
  id: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
  section: 'expense',
  name: 'Mercado',
  categoryId: CAT_FOOD,
  categoryDeleted: false,
  subgroupId: null,
  displayOrder: 1,
  isHidden: true,
};

const RESPONSE = {
  source: { type: 'simulation', id: '7', name: 'Sim enero' },
  categories: [
    {
      categoryId: CAT_RENT,
      categoryName: 'Arriendo',
      debit: '1500000',
      credit: '400000',
    },
    {
      categoryId: CAT_FOOD,
      categoryName: 'Mercado',
      debit: '400000',
      credit: '0',
    },
    {
      categoryId: CAT_NEW,
      categoryName: 'Gimnasio',
      debit: '0',
      credit: '90000',
    },
  ],
  incomes: [
    { name: 'Salario', amount: '10000000' },
    { name: 'Bono', amount: '200000' },
  ],
  warnings: [],
};

function setup(
  extraRows: ColumnarRow[] = [],
  cells: ReadonlyMap<string, number> = new Map(),
  response: unknown = RESPONSE
) {
  (api.fetchSimulations as jest.Mock).mockResolvedValue([
    { id: 7, name: 'Sim enero' },
  ]);
  (api.fetchPeriods as jest.Mock).mockResolvedValue([PERIOD]);
  (api.fetchPreloadSource as jest.Mock).mockResolvedValue(response);
  const onApply = jest.fn();
  render(
    <PreloadDialog
      open
      onOpenChange={jest.fn()}
      planId="plan-1"
      rows={[...ROWS, HIDDEN_FOOD, ...extraRows]}
      monthKeys={MONTHS}
      cells={cells}
      onApply={onApply}
    />
  );
  return { onApply };
}

const amountOf = (key: string) =>
  document.querySelector(`[data-preload-amount="${key}"]`)?.textContent;

const RENT_ID = ROWS.find((r) => r.categoryId === CAT_RENT)!.id;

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

  it('modo "Solo celdas vacías" evalúa cada subcolumna: conserva Débito y llena Crédito', async () => {
    const { onApply } = setup(
      [],
      new Map([[cellKey(RENT_ID, MONTHS[0], 'debit'), 5]])
    );
    await pickSimulation();
    await userEvent.click(screen.getByLabelText('Solo celdas vacías'));
    await userEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    const rent = onApply.mock.calls[0][0].changes.filter(
      (c: { rowId: string }) => c.rowId === RENT_ID
    );
    expect(rent).toEqual([
      ...MONTHS.flatMap((monthKey, i) => [
        ...(i === 0
          ? []
          : [
              {
                rowId: RENT_ID,
                monthKey,
                paymentType: 'debit',
                before: 0,
                after: 150_000_000,
              },
            ]),
        {
          rowId: RENT_ID,
          monthKey,
          paymentType: 'credit',
          before: 0,
          after: 40_000_000,
        },
      ]),
    ]);
  });

  it('"Reemplazar todo" es el modo por defecto', async () => {
    setup();
    expect(await screen.findByLabelText('Reemplazar todo')).toBeChecked();
  });

  it('las opciones de "Tipo de fuente" van en orden y "Periodo real" ya no existe', async () => {
    setup();
    const select = await screen.findByTestId('preload-source-type');
    expect(
      within(select)
        .getAllByRole('option')
        .map((o) => ({
          value: (o as HTMLOptionElement).value,
          text: o.textContent,
        }))
    ).toEqual([
      { value: 'period', text: 'Presupuesto de un periodo' },
      { value: 'period_actuals', text: 'Gastos reales de un periodo' },
      { value: 'simulation', text: 'Simulación' },
      { value: 'month', text: 'Otro mes del mismo plan' },
    ]);
    expect(screen.queryByText('Periodo real')).not.toBeInTheDocument();
  });

  it.each([
    ['period', 'Presupuesto de un periodo'],
    ['period_actuals', 'Gastos reales de un periodo'],
  ])('elegir "%s" pide la fuente con ese tipo', async (type, label) => {
    setup();
    await userEvent.selectOptions(
      await screen.findByTestId('preload-source-type'),
      label
    );
    const select = screen.getByLabelText('Fuente');
    await waitFor(() =>
      expect(within(select).getByText(/Enero/)).toBeInTheDocument()
    );
    await userEvent.selectOptions(select, 'p-1');
    await waitFor(() =>
      expect(api.fetchPreloadSource).toHaveBeenCalledWith('plan-1', type, 'p-1')
    );
  });

  it('la vista previa muestra Débito y Crédito por separado en gastos y un solo monto en ingresos', async () => {
    setup();
    await pickSimulation();
    await screen.findByLabelText('Crear fila "Gimnasio"');
    expect(
      screen.getAllByRole('columnheader').map((h) => h.textContent)
    ).toEqual(['Origen', 'Destino', 'Débito', 'Crédito']);
    expect(amountOf(`expense:${CAT_RENT}:debit`)).toBe(formatCop(150_000_000));
    expect(amountOf(`expense:${CAT_RENT}:credit`)).toBe(formatCop(40_000_000));
    expect(amountOf(`expense:${CAT_NEW}:debit`)).toBe(formatCop(0));
    expect(amountOf(`expense:${CAT_NEW}:credit`)).toBe(formatCop(9_000_000));
    expect(amountOf('income:salario:debit')).toBe(formatCop(1_000_000_000));
    expect(amountOf('income:salario:credit')).toBeUndefined();
  });

  it('avisa cuántas celdas con valor quedan en 0 y coincide con los cambios aplicados', async () => {
    const orphan: ColumnarRow = {
      ...HIDDEN_FOOD,
      id: '99999999-9999-4999-8999-999999999999',
      name: 'Viajes',
      categoryId: '88888888-8888-4888-8888-888888888888',
      isHidden: false,
    };
    const { onApply } = setup(
      [orphan],
      new Map([
        [cellKey(HIDDEN_FOOD.id, MONTHS[0], 'credit'), 700],
        [cellKey(HIDDEN_FOOD.id, MONTHS[1], 'credit'), 900],
        [cellKey(orphan.id, MONTHS[2], 'debit'), 50],
        [cellKey(orphan.id, MONTHS[2], 'credit'), 60],
        [cellKey(INCOME, MONTHS[3], 'debit'), 5],
      ])
    );
    await pickSimulation();
    expect(
      await screen.findByText('4 celdas con valor quedarán en 0')
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    const { changes } = onApply.mock.calls[0][0];
    expect(
      changes.filter(
        (c: { before: number; after: number }) => c.before > 0 && c.after === 0
      )
    ).toHaveLength(4);
  });

  it('en "Solo celdas vacías" no hay aviso de celdas en 0', async () => {
    setup([], new Map([[cellKey(HIDDEN_FOOD.id, MONTHS[0], 'credit'), 700]]));
    await pickSimulation();
    expect(
      await screen.findByText('1 celda con valor quedará en 0')
    ).toBeInTheDocument();
    await userEvent.click(screen.getByLabelText('Solo celdas vacías'));
    expect(
      screen.queryByText(/celdas? con valor quedar/)
    ).not.toBeInTheDocument();
  });

  it('una fuente sin valores muestra "No hay valores que aplicar"', async () => {
    setup([], new Map(), {
      source: { type: 'simulation', id: '7', name: 'Sim enero' },
      categories: [],
      incomes: [],
      warnings: [],
    });
    await pickSimulation();
    expect(
      await screen.findByText('No hay valores que aplicar')
    ).toBeInTheDocument();
  });

  it('onApply recibe exactamente los cambios por subcolumna y las filas nuevas, en una sola llamada', async () => {
    const { onApply } = setup();
    await pickSimulation();
    await screen.findByLabelText('Crear fila "Gimnasio"');
    await userEvent.selectOptions(
      screen.getByLabelText('Desde'),
      String(MONTHS[0])
    );
    await userEvent.selectOptions(
      screen.getByLabelText('Hasta'),
      String(MONTHS[0])
    );
    await userEvent.click(screen.getByRole('button', { name: 'Aplicar' }));
    expect(onApply).toHaveBeenCalledTimes(1);
    const arg = onApply.mock.calls[0][0];
    const [bono, gym] = arg.createRows;
    const change = (
      rowId: string,
      paymentType: 'debit' | 'credit',
      after: number
    ) => ({ rowId, monthKey: MONTHS[0], paymentType, before: 0, after });
    expect(arg).toEqual({
      label: 'Precargar',
      createRows: [
        { id: expect.any(String), section: 'income', name: 'Bono' },
        {
          id: expect.any(String),
          section: 'expense',
          categoryId: CAT_NEW,
          name: 'Gimnasio',
        },
      ],
      changes: [
        change(INCOME, 'debit', 1_000_000_000),
        change(bono.id, 'debit', 20_000_000),
        change(RENT_ID, 'debit', 150_000_000),
        change(RENT_ID, 'credit', 40_000_000),
        change(HIDDEN_FOOD.id, 'debit', 40_000_000),
        change(gym.id, 'credit', 9_000_000),
      ],
    });
  });

  it('cambiar de fuente mientras carga no deja "Cargando…" colgado', async () => {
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
