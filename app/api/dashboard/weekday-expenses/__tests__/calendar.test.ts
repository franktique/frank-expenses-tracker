/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET } from '../calendar/route';
import { sql } from '@/lib/db';

jest.mock('@/lib/db', () => ({ sql: jest.fn() }));

const mockSql = sql as unknown as jest.Mock;

const get = (query: string) =>
  GET(
    new NextRequest(
      `http://localhost:3000/api/dashboard/weekday-expenses/calendar${query}`
    )
  );

const row = (
  date: string,
  amount_cents: string,
  period_month: number,
  is_transfer = false
) => ({
  date,
  is_transfer,
  period_month,
  period_year: 2026,
  count: 1,
  amount_cents,
});

beforeEach(() => {
  mockSql.mockReset();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('GET /api/dashboard/weekday-expenses/calendar', () => {
  it('returns the dates with expenses whatever their period', async () => {
    mockSql.mockResolvedValueOnce([
      row('2026-08-31', '5000000', 8),
      row('2026-08-31', '100', 7),
      row('2026-08-01', '250', 7),
      row('2026-08-15', '900', 7, true),
    ]);

    const response = await get('?month=2026-08');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      month: '2026-08',
      days: [
        { date: '2026-08-01', amountCents: 250, count: 1 },
        { date: '2026-08-31', amountCents: 5000100, count: 2 },
      ],
      notices: {
        transfers: { count: 1, amountCents: 900 },
        excluded: { count: 0, amountCents: 0 },
        otherMonthPeriod: { count: 1, amountCents: 5000000 },
      },
    });
    expect(mockSql.mock.calls.map(([, ...values]) => values)).toEqual([
      [[], '2026-08-01', '2026-09-01'],
    ]);
  });

  it.each([
    ['', 'REQUIRED', 'Este parámetro es obligatorio'],
    ['?month=2026-13', 'INVALID_FORMAT', 'El valor no es válido'],
    ['?month=1999-01', 'INVALID_FORMAT', 'El valor no es válido'],
  ])('rejects %p without querying', async (query, code, message) => {
    const response = await get(query);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      errorCode: 'VALIDATION_ERROR',
      message: 'Los parámetros de la consulta no son válidos',
      errorDetails: { fields: [{ path: 'month', code, message }] },
    });
    expect(mockSql).not.toHaveBeenCalled();
  });

  it('reports the excluded categories instead of adding them', async () => {
    const id = '33333333-3333-4333-8333-333333333333';
    mockSql.mockResolvedValueOnce([
      { ...row('2026-08-31', '500', 7), is_excluded: true },
    ]);

    const response = await get(`?month=2026-08&excludedCategoryIds=${id}`);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      month: '2026-08',
      days: [],
      notices: {
        transfers: { count: 0, amountCents: 0 },
        excluded: { count: 1, amountCents: 500 },
        otherMonthPeriod: { count: 0, amountCents: 0 },
      },
    });
    expect(mockSql.mock.calls[0].slice(1)).toEqual([
      [id],
      '2026-08-01',
      '2026-09-01',
    ]);
  });

  it('hides a database error', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    const error = new Error('connection refused');
    mockSql.mockRejectedValue(error);

    const response = await get('?month=2026-08');

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      errorCode: 'INTERNAL_ERROR',
      message: 'No se pudieron cargar los gastos',
      errorDetails: {},
    });
    expect(log.mock.calls).toEqual([
      ['Error loading weekday expenses:', error],
    ]);
  });
});
