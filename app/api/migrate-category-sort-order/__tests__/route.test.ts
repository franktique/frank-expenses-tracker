/**
 * @jest-environment node
 */
const mockSql = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

import { POST } from '../route';

describe('POST /api/migrate-category-sort-order', () => {
  beforeEach(() => {
    mockSql.mockReset();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('adds the column with 50 as default', async () => {
    mockSql.mockResolvedValue([]);
    const res = await POST();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      message: 'Migración del orden de categorías aplicada',
    });
    expect(mockSql).toHaveBeenCalledTimes(1);
    const text = (mockSql.mock.calls[0][0] as TemplateStringsArray)
      .join('?')
      .replace(/\s+/g, ' ')
      .trim();
    expect(text).toBe(
      'ALTER TABLE categories ' +
        'ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 50 ' +
        'CHECK (sort_order BETWEEN 0 AND 999)'
    );
  });

  it('returns 500 with the database message', async () => {
    mockSql.mockRejectedValue(new Error('permission denied'));
    const res = await POST();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      success: false,
      error: 'permission denied',
    });
  });
});
