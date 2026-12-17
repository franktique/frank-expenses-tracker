import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { GastosPresupuestoTab } from '../gastos-presupuesto-tab';
import { useCardStatements } from '@/components/card-statements/use-card-statements';
import { reconcile } from '@/lib/card-statements/matching';
import {
  expense,
  line,
  statement,
} from '@/lib/card-statements/__tests__/factory';
import { formatPesos } from '@/lib/card-statements/format';
import type {
  ReconciliationResponse,
  StoredStatement,
} from '@/types/card-statements';

const price = (n: number) => formatPesos(n).replace(/\u00a0/g, ' ');

const mockToast = jest.fn();
jest.mock('@/context/budget-context', () => ({
  useBudget: () => ({
    refreshData: jest.fn(),
    periods: [],
    categories: [
      { id: 'cat-nu', name: 'Tarjeta Nu' },
      { id: 'cat-other', name: 'Otra categoría' },
    ],
  }),
}));
jest.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: (...a: unknown[]) => mockToast(...a) }),
}));

const CARD = { id: 'c1', bank: 'Nu', lastFour: '1111', active: true };
const PERIOD = { id: 'p1', name: 'Diciembre 2026', month: 11, year: 2026 };

const bakery = line({ description: 'Panadería Aurora', amount: 50_000 });
const bookshop = line({
  description: 'Librería Central',
  amount: 30_000,
  date: '2026-11-12',
});
const nu = statement([bakery, bookshop], {
  id: 's-nu',
  paymentCategoryId: 'cat-nu',
  totalPayment: 3_200_000,
  minimumPayment: 410_000,
});

let db: ReconciliationResponse;
const respond = (status: number, body: unknown) =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: () => Promise.resolve(body),
  });
const fetchMock = jest.fn();

function build(
  expenses = [expense({ description: 'Panadería Aurora', amount: 50_000 })],
  statements: StoredStatement[] = [nu],
  period: ReconciliationResponse['period'] = PERIOD,
  budgets: ReconciliationResponse['budgets'] = {
    'cat-nu': { expected: 3_500_000, paid: 1_000_000 },
  }
): ReconciliationResponse {
  return {
    period,
    statements,
    result: reconcile({
      statements,
      expenses,
      historyStart: '2026-01-01',
      decisions: [],
    }),
    cards: [CARD],
    fixes: {},
    budgets,
    suggestions: {},
    otherMonths: [],
  };
}

function Harness({ id = 's-nu' }: { id?: string }) {
  const c = useCardStatements({ month: 11, year: 2026 });
  const stored = c.data?.statements.find((s) => s.id === id);
  return stored ? <GastosPresupuestoTab statement={stored} c={c} /> : null;
}

beforeEach(() => {
  mockToast.mockReset();
  fetchMock.mockReset();
  db = build();
  fetchMock.mockImplementation((url: string) =>
    String(url).startsWith('/api/card-statements?')
      ? respond(200, db)
      : respond(200, { ok: true })
  );
  global.fetch = fetchMock as unknown as typeof fetch;
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.setPointerCapture = () => undefined;
  Element.prototype.scrollIntoView = () => undefined;
});

describe('GastosPresupuestoTab', () => {
  it('shows the period, the comparison and the chosen category', async () => {
    render(<Harness />);

    expect(await screen.findByText('Periodo: Diciembre 2026')).toBeVisible();
    expect(screen.getByRole('combobox')).toHaveTextContent('Tarjeta Nu');
    expect(
      within(screen.getByRole('region', { name: 'Pago total' })).getByText(
        price(3_200_000)
      )
    ).toBeVisible();
    expect(
      within(screen.getByRole('region', { name: 'Pago mínimo' })).getByText(
        price(410_000)
      )
    ).toBeVisible();
  });

  it('shows the matched expense of each movement or "sin gasto asociado"', async () => {
    render(<Harness />);

    const matched = (await screen.findByText('Panadería Aurora')).closest(
      'li'
    ) as HTMLElement;
    const open = screen.getByText('Librería Central').closest('li')!;
    expect(
      within(matched).getByText(/Registrada: "Panadería Aurora"/)
    ).toBeVisible();
    expect(within(matched).queryByText('sin gasto asociado')).toBeNull();
    expect(within(open).getByText('sin gasto asociado')).toBeVisible();
  });

  it('lists the registered expenses the statement does not charge, with "Dejar así"', async () => {
    db = build([
      expense({ description: 'Panadería Aurora', amount: 50_000 }),
      expense({
        description: 'Compra no cobrada',
        amount: 77_000,
        date: '2026-11-12',
      }),
    ]);
    render(<Harness />);

    const heading = await screen.findByText(
      'Registrados pero no en el extracto'
    );
    const group = heading.closest('section') as HTMLElement;
    expect(within(group).getByText('Compra no cobrada')).toBeVisible();
    expect(
      within(group).getByRole('button', { name: 'Dejar así' })
    ).toBeVisible();
    expect(
      within(group).queryByRole('button', { name: 'Borrar el repetido' })
    ).toBeNull();
  });

  it('offers "Borrar el repetido" for a duplicated expense', async () => {
    db = build([
      expense({ description: 'Panadería Aurora', amount: 50_000 }),
      expense({
        description: 'Panadería Aurora',
        amount: 50_000,
        date: '2026-11-11',
      }),
    ]);
    render(<Harness />);

    const heading = await screen.findByText(
      'Registrados pero no en el extracto'
    );
    const group = heading.closest('section') as HTMLElement;
    expect(
      within(group).getByRole('button', { name: 'Borrar el repetido' })
    ).toBeVisible();
    expect(
      within(group).getByRole('button', { name: 'Dejar así' })
    ).toBeVisible();
  });

  it('hides the leftovers group when every registered expense is charged', async () => {
    render(<Harness />);

    await screen.findByText('Periodo: Diciembre 2026');
    expect(screen.queryByText('Registrados pero no en el extracto')).toBeNull();
  });

  it('PATCHes the statement with the chosen payment category and recompares', async () => {
    render(<Harness />);
    await screen.findByText('Periodo: Diciembre 2026');
    db = build(
      [expense({ description: 'Panadería Aurora', amount: 50_000 })],
      [{ ...nu, paymentCategoryId: 'cat-other' }],
      PERIOD,
      { 'cat-other': { expected: 900_000, paid: 0 } }
    );

    await userEvent.click(screen.getByRole('combobox'));
    await userEvent.click(
      await screen.findByRole('option', { name: 'Otra categoría' })
    );

    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith('/api/card-statements/s-nu', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paymentCategoryId: 'cat-other' }),
      })
    );
    const total = screen.getByRole('region', { name: 'Pago total' });
    await waitFor(() =>
      expect(within(total).getByText(price(900_000))).toBeVisible()
    );
  });

  it('shows "sin periodo" when the due month has no period', async () => {
    db = build(undefined, [nu], null, {});
    render(<Harness />);

    expect(await screen.findByText('sin periodo')).toBeVisible();
  });

  it('asks for the category when the statement has none', async () => {
    db = build(undefined, [{ ...nu, paymentCategoryId: null }]);
    render(<Harness />);

    expect(
      await screen.findByText(
        'Elige la categoría de pago para compararla con tu presupuesto.'
      )
    ).toBeVisible();
    expect(screen.getByRole('combobox')).toHaveTextContent(
      'Elige la categoría'
    );
  });

  it('notes the shared statements when two statements use the category', async () => {
    const other = statement([], {
      id: 's-fa',
      bank: 'falabella',
      lastFour: '2222',
      paymentCategoryId: 'cat-nu',
      totalPayment: 800_000,
      minimumPayment: 90_000,
    });
    db = build(undefined, [nu, other]);
    render(<Harness />);

    expect(
      await screen.findByText(
        'Incluye 2 extractos que se pagan con esta categoría'
      )
    ).toBeVisible();
    expect(
      within(screen.getByRole('region', { name: 'Pago total' })).getByText(
        price(4_000_000)
      )
    ).toBeVisible();
    // Solo se listan los movimientos del extracto abierto.
    expect(screen.getByText('Panadería Aurora')).toBeVisible();
  });
});
