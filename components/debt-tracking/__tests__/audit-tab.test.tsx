import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactElement } from 'react';
import { AuditTab } from '../audit-tab';
import { useCardStatements } from '@/components/card-statements/use-card-statements';
import { reconcile } from '@/lib/card-statements/matching';
import {
  expense,
  line,
  statement,
} from '@/lib/card-statements/__tests__/factory';
import type {
  FixType,
  ReconciliationResponse,
  RegisteredExpense,
  StoredDecision,
  StoredStatement,
} from '@/types/card-statements';

const mockToast = jest.fn();
jest.mock('@/context/budget-context', () => ({
  useBudget: () => ({
    refreshData: jest.fn(),
    periods: [{ id: 'p-nov', name: 'Noviembre 2026', month: 10, year: 2026 }],
    categories: [{ id: 'cat-food', name: 'Mercado' }],
  }),
}));
jest.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: (...a: unknown[]) => mockToast(...a) }),
}));

const CARD = { id: 'c1', bank: 'Nu', lastFour: '1111', active: true };

const wrongCard = line({ description: 'Cobro A', amount: 10_000 });
const wrongMethod = line({ description: 'Cobro B', amount: 20_000 });
const otherValue = line({ description: 'Cobro C', amount: 30_000 });
const missing = line({ description: 'Cobro D', amount: 40_000 });
const missingToo = line({ description: 'Cobro F', amount: 60_000 });
const matching = line({ description: 'Cobro E', amount: 50_000 });
const payment = line({
  description: 'Pago recibido',
  amount: 100_000,
  type: 'payment',
});
const nu = statement(
  [wrongCard, wrongMethod, otherValue, missing, missingToo, matching, payment],
  { id: 's-nu' }
);
const keyOf = (description: string) =>
  nu.lines.find((l) => l.description === description)!.key;

const registered = (): RegisteredExpense[] => [
  expense({
    id: 'g-a',
    description: 'Cobro A',
    amount: 10_000,
    creditCardId: 'c9',
  }),
  expense({
    id: 'g-b',
    description: 'Cobro B',
    amount: 20_000,
    method: 'debit',
    creditCardId: null,
  }),
  expense({ id: 'g-c', description: 'Cobro C', amount: 25_000 }),
  expense({ id: 'g-e', description: 'Cobro E', amount: 50_000 }),
];

let db: ReconciliationResponse;
const build = (
  expenses = registered(),
  decisions: { key: string; decision: StoredDecision }[] = [],
  fixes: Record<string, FixType> = {},
  statements: StoredStatement[] = [nu]
): ReconciliationResponse => ({
  period: null,
  statements,
  result: reconcile({
    statements,
    expenses,
    historyStart: '2026-01-01',
    decisions: decisions.map((d) => ({ statementId: 's-nu', ...d })),
  }),
  cards: [CARD],
  fixes,
  budgets: {},
  suggestions: {},
  otherMonths: [],
});

const respond = (status: number, body: unknown) =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: () => Promise.resolve(body),
  });
const fetchMock = jest.fn();

/** Lo que se mandó a una ruta, ya leído. */
const sent = (method: string, url: string) =>
  fetchMock.mock.calls
    .filter(([u, init]) => u === url && init?.method === method)
    .map(([, init]) => (init.body ? JSON.parse(init.body) : undefined));
const order = () =>
  fetchMock.mock.calls
    .filter(([, init]) => init?.method && init.method !== 'GET')
    .map(([u, init]) => `${init.method} ${u}`);

function Harness() {
  const c = useCardStatements({ month: 11, year: 2026 });
  const stored = c.data?.statements.find((s) => s.id === 's-nu');
  return stored ? <AuditTab statement={stored} c={c} /> : null;
}

const rowOf = async (description: string) =>
  (await screen.findByText(description)).closest('li') as HTMLElement;
const confirmDialog = async () =>
  within(await screen.findByRole('alertdialog'));

/** El Deshacer del último aviso, tal como lo pulsaría el dueño. */
const pressUndo = async () => {
  const { action } = mockToast.mock.calls.at(-1)![0] as {
    action: ReactElement<{ onClick: () => void; children: string }>;
  };
  expect(action.props.children).toBe('Deshacer');
  await act(async () => action.props.onClick());
};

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

const names = (row: HTMLElement) =>
  within(row)
    .getAllByRole('button')
    .map((b) => b.textContent);

describe('AuditTab', () => {
  it('offers each inconsistency its own correction plus Reclamar al banco and Ignorar', async () => {
    render(<Harness />);

    expect(names(await rowOf('Cobro A'))).toEqual([
      'Mover a esta tarjeta',
      'Reclamar al banco',
      'Ignorar',
    ]);
    expect(names(await rowOf('Cobro B'))).toEqual([
      'Cambiar a crédito con esta tarjeta',
      'Reclamar al banco',
      'Ignorar',
    ]);
    expect(names(await rowOf('Cobro C'))).toEqual([
      'Corregir valor',
      'Reclamar al banco',
      'Ignorar',
    ]);
    expect(names(await rowOf('Cobro D'))).toEqual([
      'Registrar gasto',
      'Reclamar al banco',
      'Ignorar',
    ]);
  });

  it('shows no row for lines that match or for payments, and never offers to register them', async () => {
    render(<Harness />);
    await rowOf('Cobro A');

    expect(screen.queryByText('Cobro E')).toBeNull();
    expect(screen.queryByText('Pago recibido')).toBeNull();
    expect(
      screen.getAllByRole('button', { name: 'Registrar gasto' })
    ).toHaveLength(2);
  });

  it('never offers to register a bank fee', async () => {
    const fee = line({
      description: 'Cuota de manejo',
      amount: 9_000,
      type: 'fee',
      fee: 'handling_fee',
    });
    db = build(registered(), [], {}, [
      { ...nu, lines: [...nu.lines, ...statement([fee]).lines] },
    ]);
    render(<Harness />);
    await rowOf('Cobro A');

    expect(screen.queryByText('Cuota de manejo')).toBeNull();
    expect(
      screen.getAllByRole('button', { name: 'Registrar gasto' })
    ).toHaveLength(2);
  });

  it('matches an installment purchase by its total value, not by the installment', async () => {
    const installments = line({
      description: 'Compra a cuotas',
      amount: 900_000,
      installment: 1,
      installments: 3,
      principal: 300_000,
    });
    db = build(
      [
        ...registered(),
        expense({
          id: 'g-i',
          description: 'Compra a cuotas',
          amount: 900_000,
        }),
      ],
      [],
      {},
      [{ ...nu, lines: [...nu.lines, ...statement([installments]).lines] }]
    );
    render(<Harness />);
    await rowOf('Cobro A');

    expect(screen.queryByText('Compra a cuotas')).toBeNull();
    expect(screen.getByText('Cuadran 2')).toBeVisible();
  });

  it('moves the expense only after confirming, then records the fix and offers Deshacer', async () => {
    render(<Harness />);
    const row = await rowOf('Cobro A');

    await userEvent.click(
      within(row).getByRole('button', { name: 'Mover a esta tarjeta' })
    );
    expect(sent('PUT', '/api/expenses/g-a')).toEqual([]);
    await userEvent.click(
      (await confirmDialog()).getByRole('button', { name: 'Confirmar' })
    );

    await waitFor(() =>
      expect(sent('POST', '/api/card-statements/fixes')).toHaveLength(1)
    );
    expect(sent('PUT', '/api/expenses/g-a')).toEqual([
      { credit_card_id: 'c1', payment_method: 'credit', date: '2026-11-10' },
    ]);
    expect(sent('POST', '/api/card-statements/fixes')).toEqual([
      {
        statementId: 's-nu',
        key: keyOf('Cobro A'),
        fixType: 'move_card',
        expenseId: 'g-a',
        before: {
          credit_card_id: 'c9',
          payment_method: 'credit',
          date: '2026-11-10',
        },
      },
    ]);
    expect(order()).toEqual([
      'PUT /api/expenses/g-a',
      'POST /api/card-statements/fixes',
    ]);
    expect(mockToast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: expect.stringMatching(/^Movido a /),
        description: '"Cobro A"',
      })
    );
  });

  it('does nothing when the confirmation is cancelled', async () => {
    render(<Harness />);
    const row = await rowOf('Cobro C');

    await userEvent.click(
      within(row).getByRole('button', { name: 'Corregir valor' })
    );
    await userEvent.click(
      (await confirmDialog()).getByRole('button', { name: 'Cancelar' })
    );

    expect(order()).toEqual([]);
    expect(mockToast).not.toHaveBeenCalled();
  });

  it('undoes a fix by restoring the expense first and then deleting the record', async () => {
    render(<Harness />);
    const row = await rowOf('Cobro C');
    await userEvent.click(
      within(row).getByRole('button', { name: 'Corregir valor' })
    );
    await userEvent.click(
      (await confirmDialog()).getByRole('button', { name: 'Confirmar' })
    );
    await waitFor(() =>
      expect(sent('POST', '/api/card-statements/fixes')).toHaveLength(1)
    );
    expect(sent('PUT', '/api/expenses/g-c')).toEqual([
      { amount: 30_000, date: '2026-11-10' },
    ]);
    expect(sent('POST', '/api/card-statements/fixes')).toEqual([
      {
        statementId: 's-nu',
        key: keyOf('Cobro C'),
        fixType: 'amount',
        expenseId: 'g-c',
        before: { amount: 25_000, date: '2026-11-10' },
      },
    ]);
    fetchMock.mockClear();

    await pressUndo();

    await waitFor(() =>
      expect(sent('DELETE', '/api/card-statements/fixes')).toHaveLength(1)
    );
    expect(sent('PUT', '/api/expenses/g-c')).toEqual([
      { amount: 25_000, date: '2026-11-10' },
    ]);
    expect(sent('DELETE', '/api/card-statements/fixes')).toEqual([
      { statementId: 's-nu', key: keyOf('Cobro C') },
    ]);
    expect(order()).toEqual([
      'PUT /api/expenses/g-c',
      'DELETE /api/card-statements/fixes',
    ]);
  });

  it('changes a debit expense to credit with this card as to_credit', async () => {
    render(<Harness />);
    const row = await rowOf('Cobro B');

    await userEvent.click(
      within(row).getByRole('button', {
        name: 'Cambiar a crédito con esta tarjeta',
      })
    );
    await userEvent.click(
      (await confirmDialog()).getByRole('button', { name: 'Confirmar' })
    );

    await waitFor(() =>
      expect(sent('POST', '/api/card-statements/fixes')).toHaveLength(1)
    );
    expect(sent('PUT', '/api/expenses/g-b')).toEqual([
      { payment_method: 'credit', credit_card_id: 'c1', date: '2026-11-10' },
    ]);
    expect(sent('POST', '/api/card-statements/fixes')).toEqual([
      {
        statementId: 's-nu',
        key: keyOf('Cobro B'),
        fixType: 'to_credit',
        expenseId: 'g-b',
        before: {
          credit_card_id: null,
          payment_method: 'debit',
          date: '2026-11-10',
        },
      },
    ]);
  });

  it('keeps an ignored line as Ignorado and a claimed one as Para reclamar after reloading', async () => {
    render(<Harness />);
    await userEvent.click(
      within(await rowOf('Cobro D')).getByRole('button', { name: 'Ignorar' })
    );
    db = build(registered(), [{ key: keyOf('Cobro D'), decision: 'correct' }]);
    await userEvent.click(
      (await confirmDialog()).getByRole('button', { name: 'Confirmar' })
    );

    await waitFor(() =>
      expect(
        within(screen.getByText('Cobro D').closest('li')!).getByText('Ignorado')
      ).toBeVisible()
    );
    expect(sent('POST', '/api/card-statements/decisions')).toEqual([
      { statementId: 's-nu', key: keyOf('Cobro D'), decision: 'correct' },
    ]);
    expect(screen.getByText('Ignoradas 1')).toBeVisible();

    await userEvent.click(
      within(await rowOf('Cobro F')).getByRole('button', {
        name: 'Reclamar al banco',
      })
    );
    db = build(registered(), [
      { key: keyOf('Cobro D'), decision: 'correct' },
      { key: keyOf('Cobro F'), decision: 'disputed' },
    ]);
    await userEvent.click(
      (await confirmDialog()).getByRole('button', { name: 'Confirmar' })
    );

    await waitFor(() =>
      expect(
        within(screen.getByText('Cobro F').closest('li')!).getByText(
          'Para reclamar al banco'
        )
      ).toBeVisible()
    );
    expect(screen.getByText('Para reclamar 1')).toBeVisible();
  });

  it('registers several charges at once with the purchase prefilled', async () => {
    render(<Harness />);
    await rowOf('Cobro D');

    await userEvent.click(
      screen.getByRole('checkbox', { name: 'Elegir Cobro D' })
    );
    await userEvent.click(
      screen.getByRole('checkbox', { name: 'Elegir Cobro F' })
    );
    await userEvent.click(
      screen.getByRole('button', { name: 'Registrar los 2' })
    );

    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByText('Registrar 2 gastos')).toBeVisible();
    expect(
      dialog
        .getAllByRole('textbox', { name: 'Descripción' })
        .map((i) => (i as HTMLInputElement).value)
    ).toEqual(['Cobro D', 'Cobro F']);
  });

  it('lists the leftovers with Dejar así and Borrar el repetido', async () => {
    const bakery = line({ description: 'Panadería Aurora', amount: 70_000 });
    db = build(
      [
        ...registered(),
        expense({
          id: 'g-x',
          description: 'Compra no cobrada',
          amount: 77_000,
          date: '2026-11-12',
        }),
        expense({
          id: 'g-p1',
          description: 'Panadería Aurora',
          amount: 70_000,
        }),
        expense({
          id: 'g-p2',
          description: 'Panadería Aurora',
          amount: 70_000,
          date: '2026-11-11',
        }),
      ],
      [],
      {},
      [{ ...nu, lines: [...nu.lines, ...statement([bakery]).lines] }]
    );
    render(<Harness />);

    const group = (
      await screen.findByText('Registrados pero no en el extracto')
    ).closest('section') as HTMLElement;
    expect(within(group).getByText('Compra no cobrada')).toBeVisible();
    expect(
      within(group).getAllByRole('button', { name: 'Dejar así' })
    ).toHaveLength(2);
    expect(
      within(group).getAllByRole('button', { name: 'Borrar el repetido' })
    ).toHaveLength(1);
    expect(screen.getByText('Registrados sin cobro 1')).toBeVisible();
    expect(screen.getByText('Repetidos 1')).toBeVisible();
  });
  it('deletes the repeated expense and Deshacer creates it again with the same data', async () => {
    const bakery = line({ description: 'Panadería Aurora', amount: 70_000 });
    db = build(
      [
        ...registered(),
        expense({
          id: 'g-p1',
          description: 'Panadería Aurora',
          amount: 70_000,
        }),
        expense({
          id: 'g-p2',
          description: 'Panadería Aurora',
          amount: 70_000,
          date: '2026-11-11',
        }),
      ],
      [],
      {},
      [{ ...nu, lines: [...nu.lines, ...statement([bakery]).lines] }]
    );
    const stored = {
      id: 'g-p2',
      category_id: 'cat-food',
      period_id: 'p-nov',
      date: '2026-11-11T00:00:00.000Z',
      event: null,
      event_id: null,
      payment_method: 'credit',
      description: 'Panadería Aurora',
      amount: '70000.00',
      source_fund_id: 'fund-1',
      destination_fund_id: null,
      credit_card_id: 'c1',
      pending: false,
      is_verified: true,
      store_name: null,
    };
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      if (String(url).startsWith('/api/card-statements?'))
        return respond(200, db);
      if (url === '/api/expenses/g-p2' && init?.method === 'GET')
        return respond(200, stored);
      return respond(200, { ok: true });
    });
    render(<Harness />);

    const group = (
      await screen.findByText('Registrados pero no en el extracto')
    ).closest('section') as HTMLElement;
    await userEvent.click(
      within(group).getByRole('button', { name: 'Borrar el repetido' })
    );
    const dialog = await confirmDialog();
    expect(dialog.getByText(/Podrás deshacerlo\./)).toBeVisible();
    await userEvent.click(dialog.getByRole('button', { name: 'Borrar' }));

    await waitFor(() => expect(order()).toEqual(['DELETE /api/expenses/g-p2']));
    expect(mockToast.mock.calls.at(-1)![0].title).toBe('Gasto borrado');

    await pressUndo();

    await waitFor(() =>
      expect(sent('POST', '/api/expenses')).toEqual([
        {
          category_id: 'cat-food',
          period_id: 'p-nov',
          date: '2026-11-11',
          event_id: null,
          payment_method: 'credit',
          description: 'Panadería Aurora',
          amount: 70000,
          source_fund_id: 'fund-1',
          credit_card_id: 'c1',
          pending: false,
          is_verified: true,
          store_name: null,
        },
      ])
    );
    expect(order()).toEqual([
      'DELETE /api/expenses/g-p2',
      'POST /api/expenses',
    ]);
  });
});
