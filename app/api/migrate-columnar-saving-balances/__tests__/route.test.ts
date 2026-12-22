/**
 * @jest-environment node
 */
const mockSql = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

import { GET, POST } from '../route';

describe('POST /api/migrate-columnar-saving-balances', () => {
  beforeEach(() => {
    mockSql.mockReset();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('adds the balance column in a single statement', async () => {
    mockSql.mockResolvedValue([]);
    const res = await POST();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      message:
        'Migración de saldos iniciales de ahorro del plan columnar aplicada',
    });
    expect(mockSql).toHaveBeenCalledTimes(1);
    const text = (mockSql.mock.calls[0][0] as TemplateStringsArray)
      .join('?')
      .replace(/\s+/g, ' ')
      .trim();
    expect(text).toBe(
      'ALTER TABLE columnar_plan_rows ' +
        'ADD COLUMN IF NOT EXISTS initial_balance NUMERIC(15,2) NOT NULL DEFAULT 0 ' +
        'CHECK (initial_balance BETWEEN -999999999999 AND 999999999999)'
    );
  });

  it('returns 500 with the database message when the table is missing', async () => {
    mockSql.mockRejectedValue(
      new Error('relation "columnar_plan_rows" does not exist')
    );
    const res = await POST();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      success: false,
      error: 'relation "columnar_plan_rows" does not exist',
    });
  });
});

describe('GET /api/migrate-columnar-saving-balances', () => {
  it('answers 405', async () => {
    const res = await GET();
    expect(res.status).toBe(405);
    expect(await res.json()).toEqual({
      success: false,
      error:
        'Este endpoint solo acepta POST. Usa POST /api/migrate-columnar-saving-balances.',
    });
  });
});
