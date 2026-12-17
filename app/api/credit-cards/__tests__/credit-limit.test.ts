/**
 * @jest-environment node
 */
const mockSql = jest.fn();
const mockQuery = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: Object.assign((...args: unknown[]) => mockSql(...args), {
    query: (...args: unknown[]) => mockQuery(...args),
  }),
}));

import { NextRequest } from 'next/server';
import { GET as getById, PUT } from '../[id]/route';
import { GET, POST } from '../route';

const ID = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b';
const ctx = { params: Promise.resolve({ id: ID }) };
const request = (method: string, body?: unknown) =>
  new NextRequest('http://t/api/credit-cards', {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const CARD = {
  bank_name: 'Nu',
  franchise: 'mastercard',
  last_four_digits: '1111',
};
const ROW = {
  id: ID,
  bank_name: 'Nu',
  franchise: 'mastercard',
  last_four_digits: '1111',
  is_active: true,
  cutoff_day: 18,
  created_at: '2026-11-01T00:00:00.000Z',
  updated_at: '2026-11-01T00:00:00.000Z',
};

const text = (strings: TemplateStringsArray) =>
  strings.join('?').replace(/\s+/g, ' ').trim();
const callsWith = (part: string) =>
  mockSql.mock.calls.filter(([s]) => text(s).includes(part));

beforeEach(() => {
  mockSql.mockReset();
  mockSql.mockResolvedValue([]);
  mockQuery.mockReset();
  mockQuery.mockResolvedValue([]);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

const NEGATIVE = {
  code: 'too_small',
  minimum: 0,
  type: 'number',
  inclusive: true,
  exact: false,
  message: 'El cupo no puede ser negativo',
  path: ['credit_limit'],
};
const NOT_INTEGER = {
  code: 'invalid_type',
  expected: 'integer',
  received: 'float',
  message: 'El cupo debe ser un número entero',
  path: ['credit_limit'],
};
const NOT_A_NUMBER = {
  code: 'invalid_type',
  expected: 'number',
  received: 'string',
  message: 'El cupo debe ser un número entero',
  path: ['credit_limit'],
};

describe('POST /api/credit-cards credit_limit', () => {
  const insertedValues = (limit: number | null) => [
    'Nu',
    'mastercard',
    '1111',
    true,
    null,
    limit,
  ];

  const create = async (credit_limit?: number | null) => {
    mockSql.mockImplementation((strings: TemplateStringsArray) =>
      Promise.resolve(
        text(strings).startsWith('INSERT')
          ? [{ ...ROW, cutoff_day: null, credit_limit: '5000000' }]
          : []
      )
    );
    const res = await POST(
      request('POST', {
        ...CARD,
        ...(credit_limit !== undefined ? { credit_limit } : {}),
      })
    );
    const insert = callsWith('INSERT INTO credit_cards')[0];
    return { res, values: insert?.slice(1) };
  };

  it('stores a positive integer limit and returns it as a number', async () => {
    const { res, values } = await create(5_000_000);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({
      success: true,
      credit_card: { ...ROW, cutoff_day: null, credit_limit: 5_000_000 },
      message: 'Tarjeta de crédito creada exitosamente',
    });
    expect(values).toEqual(insertedValues(5_000_000));
  });

  it.each([
    ['0 is stored as null', 0],
    ['null is stored as null', null],
    ['an omitted limit is stored as null', undefined],
  ])('%s', async (_n, limit) => {
    const { res, values } = await create(limit);
    expect(res.status).toBe(201);
    expect(values).toEqual(insertedValues(null));
  });

  it.each([
    ['-5', -5, NEGATIVE],
    ['1.5', 1.5, NOT_INTEGER],
    ['"abc"', 'abc', NOT_A_NUMBER],
  ])('rejects %s with the Spanish message', async (_n, limit, issue) => {
    const res = await POST(request('POST', { ...CARD, credit_limit: limit }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: 'Validation failed',
      details: [issue],
    });
    expect(mockSql).not.toHaveBeenCalled();
  });
});

describe('PUT /api/credit-cards/[id] credit_limit', () => {
  const update = async (credit_limit: unknown) => {
    mockSql.mockResolvedValue([ROW]);
    mockQuery.mockResolvedValue([{ ...ROW, credit_limit: '2500000' }]);
    return PUT(request('PUT', { credit_limit }), ctx);
  };

  it('stores a positive integer limit and returns it as a number', async () => {
    const res = await update(2_500_000);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ...ROW, credit_limit: 2_500_000 });
    expect(mockQuery).toHaveBeenCalledTimes(1);
    const [query, values] = mockQuery.mock.calls[0];
    expect(query.replace(/\s+/g, ' ').trim()).toBe(
      'UPDATE credit_cards SET credit_limit = $1, updated_at = NOW() WHERE id = $2 RETURNING *'
    );
    expect(values).toEqual([2_500_000, ID]);
  });

  it.each([
    ['0', 0],
    ['null', null],
  ])('%s clears the limit', async (_n, limit) => {
    await update(limit);
    expect(mockQuery.mock.calls[0][1]).toEqual([null, ID]);
  });

  it('leaves the limit alone when it is omitted', async () => {
    mockSql.mockResolvedValue([ROW]);
    mockQuery.mockResolvedValue([ROW]);
    await PUT(request('PUT', { cutoff_day: 20 }), ctx);
    const [query, values] = mockQuery.mock.calls[0];
    expect(query).not.toContain('credit_limit');
    expect(values).toEqual([20, ID]);
  });

  it.each([
    ['-5', -5, NEGATIVE],
    ['1.5', 1.5, NOT_INTEGER],
    ['"abc"', 'abc', NOT_A_NUMBER],
  ])('rejects %s with the Spanish message', async (_n, limit, issue) => {
    const res = await update(limit);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: 'Validation failed',
      details: [issue],
    });
    expect(mockQuery).not.toHaveBeenCalled();
  });
});

describe('GET credit cards credit_limit', () => {
  it('lists the limit as a number, or null when there is none', async () => {
    mockSql.mockResolvedValue([
      { ...ROW, credit_limit: '5000000' },
      { ...ROW, id: 'other', credit_limit: null },
    ]);
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      credit_cards: [
        { ...ROW, credit_limit: 5_000_000 },
        { ...ROW, id: 'other', credit_limit: null },
      ],
      total_count: 2,
    });
    expect(text(mockSql.mock.calls[0][0])).toContain('credit_limit');
  });

  it('returns one card with the limit as a number', async () => {
    mockSql.mockResolvedValue([{ ...ROW, credit_limit: '5000000' }]);
    const res = await getById(request('GET'), ctx);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ...ROW, credit_limit: 5_000_000 });
  });

  it('returns null for a card without a limit', async () => {
    mockSql.mockResolvedValue([{ ...ROW, credit_limit: null }]);
    const res = await getById(request('GET'), ctx);
    expect(await res.json()).toEqual({ ...ROW, credit_limit: null });
  });
});

describe('credit cards before the credit_limit migration', () => {
  const MISSING = Object.assign(
    new Error('column "credit_limit" does not exist'),
    { code: '42703' }
  );
  const MISSING_BODY = {
    code: 'missing_migration',
    error: 'Falta preparar el cupo y los extractos.',
  };
  const LEGACY_ROW = {
    id: ID,
    bank_name: 'Nu',
    franchise: 'mastercard',
    last_four_digits: '1111',
    is_active: true,
    cutoff_day: 18,
    created_at: '2026-11-01T00:00:00.000Z',
    updated_at: '2026-11-01T00:00:00.000Z',
  };

  it('GET lists the cards with credit_limit null', async () => {
    mockSql.mockImplementation((strings: TemplateStringsArray) =>
      text(strings).includes('credit_limit')
        ? Promise.reject(MISSING)
        : Promise.resolve([LEGACY_ROW])
    );
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      credit_cards: [{ ...LEGACY_ROW, credit_limit: null }],
      total_count: 1,
    });
    expect(mockSql).toHaveBeenCalledTimes(2);
  });

  it('GET still fails with 500 on any other database error', async () => {
    mockSql.mockRejectedValue(new Error('sin conexión'));
    const res = await GET();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'sin conexión' });
  });

  it('POST with a limit answers 409 missing_migration', async () => {
    mockSql.mockImplementation((strings: TemplateStringsArray) =>
      text(strings).startsWith('INSERT')
        ? Promise.reject(MISSING)
        : Promise.resolve([])
    );
    const res = await POST(
      request('POST', { ...CARD, credit_limit: 5_000_000 })
    );
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual(MISSING_BODY);
    expect(callsWith('INSERT INTO credit_cards')).toHaveLength(1);
  });

  it('POST without a limit still creates the card', async () => {
    mockSql.mockImplementation((strings: TemplateStringsArray) => {
      const sqlText = text(strings);
      if (sqlText.startsWith('INSERT') && sqlText.includes('credit_limit'))
        return Promise.reject(MISSING);
      return Promise.resolve(sqlText.startsWith('INSERT') ? [LEGACY_ROW] : []);
    });
    const res = await POST(request('POST', CARD));
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({
      success: true,
      credit_card: { ...LEGACY_ROW, credit_limit: null },
      message: 'Tarjeta de crédito creada exitosamente',
    });
    const fallback = callsWith('INSERT INTO credit_cards').at(-1)!;
    expect(fallback.slice(1)).toEqual(['Nu', 'mastercard', '1111', true, null]);
  });

  it('PUT with a limit answers 409 missing_migration', async () => {
    mockSql.mockResolvedValue([LEGACY_ROW]);
    mockQuery.mockRejectedValue(MISSING);
    const res = await PUT(request('PUT', { credit_limit: 2_500_000 }), ctx);
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual(MISSING_BODY);
  });

  it('PUT without a limit keeps working', async () => {
    mockSql.mockResolvedValue([LEGACY_ROW]);
    mockQuery.mockResolvedValue([LEGACY_ROW]);
    const res = await PUT(request('PUT', { cutoff_day: 20 }), ctx);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ...LEGACY_ROW, credit_limit: null });
  });
});
