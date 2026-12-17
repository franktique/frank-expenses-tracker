import { renderHook, act, waitFor } from '@testing-library/react';
import { useCardStatements } from '../use-card-statements';

const refreshData = jest.fn();
jest.mock('@/context/budget-context', () => ({
  useBudget: () => ({ refreshData }),
}));

const STORED = {
  id: 'e1',
  category_id: '11111111-1111-4111-8111-111111111111',
  period_id: '22222222-2222-4222-8222-222222222222',
  date: '2026-12-03T00:00:00.000Z',
  event: null,
  event_id: null,
  payment_method: 'credit',
  description: 'Netflix',
  amount: '45900.00',
  source_fund_id: '33333333-3333-4333-8333-333333333333',
  destination_fund_id: null,
  credit_card_id: '44444444-4444-4444-8444-444444444444',
  pending: false,
  is_verified: true,
  store_name: 'Netflix.com',
  category_name: 'Suscripciones',
  period_name: 'Diciembre 2026',
};

const fetchMock = jest.fn();

beforeEach(() => {
  refreshData.mockReset();
  fetchMock.mockReset();
  fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    if (url === '/api/expenses/e1' && method === 'GET')
      return { ok: true, json: async () => STORED };
    if (url === '/api/expenses/e1' && method === 'DELETE')
      return { ok: true, json: async () => STORED };
    if (url === '/api/expenses' && method === 'POST')
      return { ok: true, json: async () => ({ id: 'e2' }) };
    return { ok: true, json: async () => ({}) };
  });
  global.fetch = fetchMock as unknown as typeof fetch;
});

const writes = () =>
  fetchMock.mock.calls
    .filter(([url]) => String(url).startsWith('/api/expenses'))
    .map(([url, init]) => ({
      url,
      method: init?.method ?? 'GET',
      body: init?.body ? JSON.parse(init.body) : undefined,
    }));

describe('removeExpense', () => {
  it('deletes the expense and returns a restore that recreates it with the same data', async () => {
    const { result } = renderHook(() => useCardStatements(null));
    await waitFor(() => expect(result.current.status).toBe('ready'));

    let restore!: () => Promise<void>;
    await act(async () => {
      restore = await result.current.removeExpense('e1');
    });

    expect(writes()).toEqual([
      { url: '/api/expenses/e1', method: 'GET', body: undefined },
      { url: '/api/expenses/e1', method: 'DELETE', body: undefined },
    ]);

    await act(async () => {
      await restore();
    });

    expect(writes()[2]).toEqual({
      url: '/api/expenses',
      method: 'POST',
      body: {
        category_id: '11111111-1111-4111-8111-111111111111',
        period_id: '22222222-2222-4222-8222-222222222222',
        date: '2026-12-03',
        event_id: null,
        payment_method: 'credit',
        description: 'Netflix',
        amount: 45900,
        source_fund_id: '33333333-3333-4333-8333-333333333333',
        credit_card_id: '44444444-4444-4444-8444-444444444444',
        pending: false,
        is_verified: true,
        store_name: 'Netflix.com',
      },
    });
    expect(writes()).toHaveLength(3);
  });

  it('omits the optional ids the expense did not have', async () => {
    fetchMock.mockImplementation(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      if (url === '/api/expenses/e1' && method === 'GET')
        return {
          ok: true,
          json: async () => ({
            ...STORED,
            source_fund_id: null,
            credit_card_id: null,
            store_name: null,
            pending: true,
            payment_method: 'cash',
          }),
        };
      return { ok: true, json: async () => ({}) };
    });
    const { result } = renderHook(() => useCardStatements(null));
    await waitFor(() => expect(result.current.status).toBe('ready'));

    let restore!: () => Promise<void>;
    await act(async () => {
      restore = await result.current.removeExpense('e1');
    });
    await act(async () => {
      await restore();
    });

    expect(writes()[2].body).toEqual({
      category_id: '11111111-1111-4111-8111-111111111111',
      period_id: '22222222-2222-4222-8222-222222222222',
      date: '2026-12-03',
      event_id: null,
      payment_method: 'cash',
      description: 'Netflix',
      amount: 45900,
      credit_card_id: null,
      pending: true,
      is_verified: true,
      store_name: null,
    });
  });
});
