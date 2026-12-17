import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DebtTrackingMain } from '../debt-tracking-main';
import type { CardSummary } from '@/lib/debt-tracking/card-limit';

jest.mock('@/context/budget-context', () => ({
  useBudget: () => ({ activePeriod: null }),
}));

const fetchMock = global.fetch as jest.Mock;

const entry = (
  id: string,
  bank: string,
  lastFour: string,
  over: Partial<CardSummary> = {}
): CardSummary => ({
  card: {
    id,
    bank_name: bank,
    franchise: 'visa',
    last_four_digits: lastFour,
    is_active: true,
    cutoff_day: null,
    credit_limit: null,
  },
  debts_count: 0,
  limit: {
    limit: null,
    balance: 0,
    balanceSource: 'debts',
    balanceCutoff: null,
    available: null,
    usedPercent: null,
    overLimit: false,
    debtsBalance: 0,
    debtsDifference: null,
  },
  statements: [],
  ...over,
});

const json = (status: number, body: unknown) => ({
  ok: status < 400,
  status,
  json: async () => body,
});

function route(handlers: Record<string, () => unknown>) {
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const key = `${init?.method ?? 'GET'} ${url}`;
    const handler = handlers[key];
    if (!handler) throw new Error(`unexpected request: ${key}`);
    return handler();
  });
}

beforeEach(() => fetchMock.mockReset());

async function openCardsTab() {
  const user = userEvent.setup();
  await user.click(
    await screen.findByRole('tab', { name: /Tarjetas de crédito/ })
  );
  return user;
}

describe('DebtTrackingMain cards tab', () => {
  it('shows active cards that have no debts', async () => {
    route({
      'GET /api/debt-obligations': () => json(200, { debts: [] }),
      'GET /api/debt-obligations/cards': () =>
        json(200, { cards: [entry('c1', 'Nu', '1111')] }),
    });
    render(<DebtTrackingMain />);

    await openCardsTab();

    expect(await screen.findByText('Nu')).toBeInTheDocument();
    expect(screen.getByText('···1111')).toBeInTheDocument();
    expect(
      screen.queryByText(
        'No tienes tarjetas de crédito. Créalas en Tarjetas de crédito.'
      )
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('tab', { name: /Tarjetas de crédito\s*1/ })
    ).toBeInTheDocument();
  });

  it('shows the empty message only when the merged list is empty', async () => {
    route({
      'GET /api/debt-obligations': () => json(200, { debts: [] }),
      'GET /api/debt-obligations/cards': () => json(200, { cards: [] }),
    });
    render(<DebtTrackingMain />);

    await openCardsTab();

    expect(
      await screen.findByText(
        'No tienes tarjetas de crédito. Créalas en Tarjetas de crédito.'
      )
    ).toBeInTheDocument();
  });

  it('offers to prepare the limit and statements when the migration is missing', async () => {
    let prepared = false;
    route({
      'GET /api/debt-obligations': () => json(200, { debts: [] }),
      'GET /api/debt-obligations/cards': () =>
        prepared
          ? json(200, { cards: [entry('c1', 'Nu', '1111')] })
          : json(409, {
              code: 'missing_migration',
              error: 'Falta preparar el cupo y los extractos.',
            }),
      'POST /api/migrate-credit-card-limit': () => {
        prepared = true;
        return json(200, { success: true });
      },
      'POST /api/migrate-card-statements': () => json(200, { success: true }),
    });
    render(<DebtTrackingMain />);
    const user = await openCardsTab();

    await user.click(
      await screen.findByRole('button', { name: 'Preparar cupo y extractos' })
    );

    expect(await screen.findByText('Nu')).toBeInTheDocument();
    const posts = fetchMock.mock.calls
      .filter(([, init]) => init?.method === 'POST')
      .map(([url]) => url);
    expect(posts).toEqual([
      '/api/migrate-credit-card-limit',
      '/api/migrate-card-statements',
    ]);
  });

  it('keeps the debts of a card inside its group', async () => {
    const debt = {
      id: 'd1',
      name: 'Compra TV',
      credit_card_id: 'c1',
      category_id: null,
      monto_original: 1_000_000,
      plazo_original: 12,
      saldo_actual: 800_000,
      cuotas_pendientes: 8,
      pago_mensual: 100_000,
      valor_seguro: 0,
      dia_pago: 5,
      is_active: true,
      created_at: '2026-01-01T00:00:00.000Z',
      credit_card: {
        id: 'c1',
        bank_name: 'Nu',
        franchise: 'visa',
        last_four_digits: '1111',
      },
    };
    route({
      'GET /api/debt-obligations': () => json(200, { debts: [debt] }),
      'GET /api/debt-obligations/cards': () =>
        json(200, {
          cards: [entry('c1', 'Nu', '1111', { debts_count: 1 })],
        }),
    });
    render(<DebtTrackingMain />);

    await openCardsTab();

    await waitFor(() =>
      expect(screen.getByText('Compra TV')).toBeInTheDocument()
    );
    expect(screen.getByText('1 deuda')).toBeInTheDocument();
  });
});
