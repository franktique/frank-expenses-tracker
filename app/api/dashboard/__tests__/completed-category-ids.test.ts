/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET } from '../route';
import { sql } from '@/lib/db';

jest.mock('@/lib/db', () => ({
  sql: jest.fn(),
}));

const mockSql = sql as unknown as jest.Mock;

const PERIOD = { id: 'period-1', name: 'Diciembre', is_open: true };
const ROW = {
  category_id: 'cat-1',
  category_name: 'Mercado',
  credit_budget: '0',
  cash_debit_budget: '500000',
  expected_amount: '500000',
  total_amount: '430000',
  confirmed_amount: '430000',
  pending_amount: '0',
  credit_amount: '0',
  debit_amount: '0',
  cash_amount: '430000',
  remaining: '70000',
};

const makeRequest = () =>
  new NextRequest('http://localhost:3000/api/dashboard');

// Orden de consultas: periodo, ingresos, gastos, resumen, no verificados, marcas.
const mockFullFlow = (completions: unknown) => {
  mockSql
    .mockResolvedValueOnce([PERIOD])
    .mockResolvedValueOnce([{ total_income: '1000000' }])
    .mockResolvedValueOnce([{ total_expenses: '430000' }])
    .mockResolvedValueOnce([ROW])
    .mockResolvedValueOnce([{ unverified_count: '0' }]);
  if (completions instanceof Error || (completions as any)?.code) {
    mockSql.mockRejectedValueOnce(completions);
  } else {
    mockSql.mockResolvedValueOnce(completions);
  }
};

describe('GET /api/dashboard completedCategoryIds', () => {
  beforeEach(() => {
    mockSql.mockReset();
    jest.spyOn(console, 'log').mockImplementation(() => {});
    jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns the ids stored for the active period', async () => {
    mockFullFlow([{ category_id: 'cat-1' }, { category_id: 'cat-2' }]);
    const res = await GET(makeRequest());
    const data = await res.json();
    expect(res.status).toBe(200);
    expect(data.completedCategoryIds).toEqual(['cat-1', 'cat-2']);
  });

  it('queries completions with the active period id', async () => {
    mockFullFlow([]);
    await GET(makeRequest());
    const call = mockSql.mock.calls[5];
    expect(call.slice(1)).toEqual([PERIOD.id]);
    expect((call[0] as string[]).join('')).toContain(
      'category_payment_completions'
    );
  });

  it('returns [] when there is no active period', async () => {
    mockSql.mockResolvedValueOnce([]);
    const res = await GET(makeRequest());
    const data = await res.json();
    expect(data.completedCategoryIds).toEqual([]);
    expect(mockSql).toHaveBeenCalledTimes(1);
  });

  it('returns [] and warns (no 500) when the table does not exist', async () => {
    mockFullFlow({ code: '42P01' });
    const res = await GET(makeRequest());
    const data = await res.json();
    expect(res.status).toBe(200);
    expect(data.completedCategoryIds).toEqual([]);
    expect(console.warn).toHaveBeenCalled();
  });

  it('leaves the rest of the response unchanged', async () => {
    mockFullFlow([{ category_id: 'cat-1' }]);
    const res = await GET(makeRequest());
    const data = await res.json();
    expect(data.totalIncome).toBe(1000000);
    expect(data.totalExpenses).toBe(430000);
    expect(data.unverified_expenses_count).toBe(0);
    expect(data.budgetSummary).toHaveLength(1);
    expect(data.budgetSummary[0].cash_debit_budget).toBe(500000);
  });
});
