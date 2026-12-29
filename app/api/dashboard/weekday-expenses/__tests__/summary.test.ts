/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET } from '../summary/route';
import { sql } from '@/lib/db';

jest.mock('@/lib/db', () => ({ sql: jest.fn() }));

const mockSql = sql as unknown as jest.Mock;

const PERIOD_ID = '33333333-3333-4333-8333-333333333333';
const MISSING_ID = '99999999-9999-4999-8999-999999999999';

const get = (query: string, headers?: Record<string, string>) =>
  GET(
    new NextRequest(
      `http://localhost:3000/api/dashboard/weekday-expenses/summary${query}`,
      { headers }
    )
  );

const sentValues = () => mockSql.mock.calls.map(([, ...values]) => values);

const period = { id: PERIOD_ID, name: 'Agosto 2026', month: 7, year: 2026 };

const largest = {
  id: 'e1',
  date: '2026-08-31',
  description: 'Mercado',
  categoryName: 'Hogar',
  amountCents: '8000000',
};

const groupRow = {
  period_id: PERIOD_ID,
  date: '2026-08-31',
  is_transfer: false,
  count: 2,
  amount_cents: '12050000',
  has_negative: false,
  largest,
};

beforeEach(() => {
  mockSql.mockReset();
  // Still 28 December in Colombia.
  jest.useFakeTimers({ now: new Date('2026-12-29T03:00:00Z') });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe('GET /api/dashboard/weekday-expenses/summary', () => {
  it('summarizes the existing periods, ignoring the period header', async () => {
    mockSql.mockResolvedValueOnce([period]).mockResolvedValueOnce([
      groupRow,
      {
        ...groupRow,
        is_transfer: true,
        count: 1,
        amount_cents: '2000000',
      },
    ]);

    const response = await get(`?periodIds=${PERIOD_ID},${MISSING_ID}`, {
      'X-Period-Id': MISSING_ID,
    });

    const empty = {
      count: 0,
      amountCents: 0,
      hasNegative: false,
      largest: null,
    };
    const monday = {
      count: 2,
      amountCents: 12050000,
      hasNegative: false,
      largest: { ...largest, amountCents: 8000000 },
    };
    // August 2026 starts on Saturday and has 31 days.
    const occurrences = [5, 4, 4, 4, 4, 5, 5];
    const none = { count: 0, amountCents: 0 };
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      today: '2026-12-28',
      periods: [period],
      weekdays: occurrences.map((n, i) => ({
        weekday: i + 1,
        occurrences: n,
        total: i === 0 ? monday : empty,
        average: i === 0 ? monday : empty,
      })),
      rows: [
        {
          periodId: PERIOD_ID,
          weekdays: occurrences.map((n, i) => ({
            weekday: i + 1,
            totalCents: i === 0 ? 12050000 : 0,
            averageCents: i === 0 ? 12050000 : 0,
            occurrences: n,
          })),
        },
      ],
      notices: {
        transfers: { count: 1, amountCents: 2000000 },
        excluded: none,
        outsidePeriodMonth: none,
        outsideAverage: none,
        outsideRowAverage: none,
      },
    });
    expect(sentValues()).toEqual([
      [[PERIOD_ID, MISSING_ID]],
      [[], [PERIOD_ID, MISSING_ID]],
    ]);
  });

  const required = {
    path: 'periodIds',
    code: 'REQUIRED',
    message: 'Este parámetro es obligatorio',
  };
  const invalid = {
    path: 'periodIds',
    code: 'INVALID_FORMAT',
    message: 'El valor no es válido',
  };
  const tooMany = {
    path: 'periodIds',
    code: 'TOO_MANY',
    message: 'Se permiten 240 periodos como máximo',
  };
  const manyIds = Array.from(
    { length: 241 },
    (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`
  ).join(',');

  it.each([
    ['no periods', '', required],
    ['a malformed id', '?periodIds=abc', invalid],
    ['241 periods', `?periodIds=${manyIds}`, tooMany],
  ])('rejects %s without querying', async (_, query, issue) => {
    const response = await get(query);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({
      errorCode: 'VALIDATION_ERROR',
      message: 'Los parámetros de la consulta no son válidos',
      errorDetails: { fields: [issue] },
    });
    expect(mockSql).not.toHaveBeenCalled();
  });

  it('reports the excluded categories instead of adding them', async () => {
    mockSql
      .mockResolvedValueOnce([period])
      .mockResolvedValueOnce([{ ...groupRow, is_excluded: true }]);

    const response = await get(
      `?periodIds=${PERIOD_ID}&excludedCategoryIds=${MISSING_ID}`
    );

    const body = await response.json();
    expect(response.status).toBe(200);
    expect(body.notices.excluded).toEqual({ count: 2, amountCents: 12050000 });
    expect(body.weekdays[0].total).toEqual({
      count: 0,
      amountCents: 0,
      hasNegative: false,
      largest: null,
    });
    expect(sentValues()[1]).toEqual([[MISSING_ID], [PERIOD_ID]]);
  });

  it('hides a database error', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    const error = new Error('connection refused');
    mockSql.mockRejectedValue(error);

    const response = await get(`?periodIds=${PERIOD_ID}`);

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
