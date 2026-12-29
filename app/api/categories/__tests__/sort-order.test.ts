/**
 * @jest-environment node
 */
const mockSql = Object.assign(jest.fn(), { query: jest.fn() });
jest.mock('@/lib/db', () => ({
  get sql() {
    return mockSql;
  },
}));

import { NextRequest } from 'next/server';
import { PUT } from '../[id]/route';

const CATEGORY = { id: 'cat-1', name: 'Mercado', sort_order: 50 };

const put = (body: unknown) =>
  PUT(
    new NextRequest('http://t/api/categories/cat-1', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: 'cat-1' }) }
  );

describe('PUT /api/categories/[id] sort_order', () => {
  beforeEach(() => {
    mockSql.mockReset();
    mockSql.query.mockReset();
  });

  it.each([0, 10, 999])('updates only sort_order with %p', async (value) => {
    const updated = { ...CATEGORY, sort_order: value };
    mockSql
      .mockResolvedValueOnce([CATEGORY])
      .mockResolvedValueOnce([updated])
      .mockResolvedValueOnce([]);
    mockSql.query.mockResolvedValue([updated]);

    const res = await put({ sort_order: value });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ...updated,
      associated_funds: [],
      default_credit_card_info: null,
    });
    expect(mockSql.query).toHaveBeenCalledTimes(1);
    const [query, values] = mockSql.query.mock.calls[0];
    expect(query.replace(/\s+/g, ' ').trim()).toBe(
      'UPDATE categories SET sort_order = $1 WHERE id = $2 RETURNING *'
    );
    expect(values).toEqual([value, 'cat-1']);
  });

  it.each([
    [-1, 'El orden debe estar entre 0 y 999'],
    [1000, 'El orden debe estar entre 0 y 999'],
    [1.5, 'El orden debe ser un número entero'],
  ])('rejects %p without touching the database', async (value, message) => {
    const res = await put({ sort_order: value });
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.error).toBe('Validation failed');
    expect(
      body.details.map((d: { path: string[]; message: string }) => [
        d.path,
        d.message,
      ])
    ).toEqual([[['sort_order'], message]]);
    expect(mockSql).not.toHaveBeenCalled();
    expect(mockSql.query).not.toHaveBeenCalled();
  });
});
