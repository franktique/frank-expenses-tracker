/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET } from '../items/route';
import { sql } from '@/lib/db';

jest.mock('@/lib/db', () => ({ sql: jest.fn() }));

const mockSql = sql as unknown as jest.Mock;

const PERIOD_ID = '33333333-3333-4333-8333-333333333333';

const get = (query: string) =>
  GET(
    new NextRequest(
      `http://localhost:3000/api/dashboard/weekday-expenses/items${query}`
    )
  );

const sentValues = () => mockSql.mock.calls.map(([, ...values]) => values);

const CATEGORY_ID = '66666666-6666-4666-8666-666666666666';

/** The amounts travel as text inside the JSON of the database. */
const categoryRows = (count: number) => [
  {
    categoryId: CATEGORY_ID,
    categoryName: 'Hogar',
    count,
    amountCents: '981230050',
  },
];

const categories = (count: number) => [
  {
    categoryId: CATEGORY_ID,
    categoryName: 'Hogar',
    count,
    amountCents: 981230050,
  },
];

const rows = (total: number, size: number) =>
  Array.from({ length: size }, (_, i) => ({
    total_count: total,
    total_cents: '981230050',
    categories: i === 0 ? categoryRows(total) : null,
    id: `e${i}`,
    date: '2026-08-31',
    period_name: 'Septiembre 2026',
    category_name: 'Hogar',
    description: 'Mercado',
    amount_cents: '8000000',
  }));

const items = (size: number) =>
  Array.from({ length: size }, (_, i) => ({
    id: `e${i}`,
    date: '2026-08-31',
    periodName: 'Septiembre 2026',
    categoryName: 'Hogar',
    description: 'Mercado',
    amountCents: 8000000,
  }));

/** What the database returns past the last expense. */
const emptyPage = (total: number, cents: string) => [
  {
    total_count: total,
    total_cents: cents,
    categories: total === 0 ? [] : categoryRows(total),
    id: null,
  },
];

beforeEach(() => {
  mockSql.mockReset();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('GET /api/dashboard/weekday-expenses/items', () => {
  const weekday = `?scope=weekday&periodIds=${PERIOD_ID}&weekday=1`;

  it.each([
    ['first', 0, 100, 100],
    ['middle', 100, 100, 200],
    ['last', 200, 50, null],
  ])(
    'returns the %s page of a weekday',
    async (_, offset, size, nextOffset) => {
      mockSql.mockResolvedValueOnce(rows(250, size));

      const response = await get(`${weekday}&measure=total&offset=${offset}`);

      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({
        count: 250,
        amountCents: 981230050,
        categories: categories(250),
        items: items(size),
        nextOffset,
      });
      expect(sentValues()).toEqual([
        [
          [],
          [PERIOD_ID],
          [PERIOD_ID],
          1,
          1,
          null,
          null,
          null,
          null,
          [PERIOD_ID],
          100,
          offset,
        ],
      ]);
    }
  );

  it('has no next page when the last one is full', async () => {
    mockSql.mockResolvedValueOnce(rows(100, 100));

    const response = await get(`${weekday}&measure=total`);

    expect(await response.json()).toEqual({
      count: 100,
      amountCents: 981230050,
      categories: categories(100),
      items: items(100),
      nextOffset: null,
    });
  });

  it('limits an average to the dates up to asOf', async () => {
    mockSql.mockResolvedValueOnce(emptyPage(0, '0'));

    const response = await get(`${weekday}&measure=average&asOf=2026-12-28`);

    expect(await response.json()).toEqual({
      count: 0,
      amountCents: 0,
      categories: [],
      items: [],
      nextOffset: null,
    });
    expect(sentValues()[0].slice(7, 10)).toEqual([
      '2026-12-28',
      '2026-12-28',
      [PERIOD_ID],
    ]);
  });

  it('returns a date whatever the period', async () => {
    mockSql.mockResolvedValueOnce(rows(1, 1));

    const response = await get('?scope=date&date=2026-08-31');

    expect(await response.json()).toEqual({
      count: 1,
      amountCents: 981230050,
      categories: categories(1),
      items: items(1),
      nextOffset: null,
    });
    expect(sentValues()).toEqual([
      [
        [],
        null,
        null,
        null,
        null,
        '2026-08-31',
        '2026-08-31',
        null,
        null,
        null,
        100,
        0,
      ],
    ]);
  });

  it('leaves the excluded categories out of the statement', async () => {
    const excluded = '44444444-4444-4444-8444-444444444444';
    mockSql.mockResolvedValueOnce(emptyPage(0, '0'));

    const response = await get(
      `?scope=date&date=2026-08-31&excludedCategoryIds=${excluded}`
    );

    expect(response.status).toBe(200);
    expect(sentValues()[0][0]).toEqual([excluded]);
  });

  it('returns no items past the end', async () => {
    mockSql.mockResolvedValueOnce(emptyPage(250, '981230050'));

    const response = await get('?scope=date&date=2026-08-31&offset=300');

    expect(await response.json()).toEqual({
      count: 250,
      amountCents: 981230050,
      categories: categories(250),
      items: [],
      nextOffset: null,
    });
  });

  it.each([
    [
      'a parameter of the other scope',
      '?scope=date&date=2026-08-31&weekday=1',
      {
        path: 'weekday',
        code: 'NOT_ALLOWED',
        message: 'Este parámetro no corresponde a la consulta',
      },
    ],
    [
      'asOf with a total',
      `${weekday}&measure=total&asOf=2026-12-28`,
      {
        path: 'asOf',
        code: 'NOT_ALLOWED',
        message: 'Este parámetro no corresponde a la consulta',
      },
    ],
    [
      'an average without asOf',
      `${weekday}&measure=average`,
      {
        path: 'asOf',
        code: 'REQUIRED',
        message: 'Este parámetro es obligatorio',
      },
    ],
    [
      'an offset between pages',
      '?scope=date&date=2026-08-31&offset=50',
      {
        path: 'offset',
        code: 'INVALID_FORMAT',
        message: 'El valor no es válido',
      },
    ],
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

  it('hides a database error', async () => {
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    const error = new Error('connection refused');
    mockSql.mockRejectedValue(error);

    const response = await get('?scope=date&date=2026-08-31');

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
