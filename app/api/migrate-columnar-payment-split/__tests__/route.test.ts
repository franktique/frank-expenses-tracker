/**
 * @jest-environment node
 */
const mockSql = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

import { GET, POST } from '../route';

function statements(): string[] {
  return mockSql.mock.calls.map((call) =>
    (call[0] as TemplateStringsArray).join('?').replace(/\s+/g, ' ').trim()
  );
}

function mockCounts(rows: Array<{ payment_type: string; total: number }>) {
  mockSql.mockImplementation((strings: TemplateStringsArray) => {
    const text = strings.join('?');
    if (text.includes('GROUP BY payment_type')) return Promise.resolve(rows);
    return Promise.resolve([]);
  });
}

describe('POST /api/migrate-columnar-payment-split', () => {
  beforeEach(() => {
    mockSql.mockReset();
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  it('applies the migration and reports the cell counts', async () => {
    mockCounts([{ payment_type: 'debit', total: 412 }]);
    const res = await POST();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      message: 'Migración Débito/Crédito del plan columnar aplicada',
      cells: { debit: 412, credit: 0 },
    });
  });

  it('returns the same body on a second call', async () => {
    mockCounts([
      { payment_type: 'debit', total: 3 },
      { payment_type: 'credit', total: 2 },
    ]);
    const first = await (await POST()).json();
    const second = await (await POST()).json();
    expect(second).toEqual(first);
    expect(second).toEqual({
      success: true,
      message: 'Migración Débito/Crédito del plan columnar aplicada',
      cells: { debit: 3, credit: 2 },
    });
  });

  it('runs SQL that adds the column, the check and the three-column key', async () => {
    mockCounts([]);
    await POST();
    const text = statements().join('\n');
    expect(text).toContain('ADD COLUMN IF NOT EXISTS payment_type');
    expect(text).toContain("DEFAULT 'debit'");
    expect(text).toContain('columnar_plan_cells_payment_type_check');
    expect(text).toContain("CHECK (payment_type IN ('debit','credit'))");
    expect(text).toContain('PRIMARY KEY (row_id, month_key, payment_type)');
  });

  it('returns 500 with the database message when the table is missing', async () => {
    mockSql.mockRejectedValue(
      new Error('relation "columnar_plan_cells" does not exist')
    );
    const res = await POST();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      success: false,
      error: 'relation "columnar_plan_cells" does not exist',
    });
  });
});

describe('GET /api/migrate-columnar-payment-split', () => {
  it('answers 405', async () => {
    const res = await GET();
    expect(res.status).toBe(405);
    expect(await res.json()).toEqual({
      success: false,
      error:
        'Este endpoint solo acepta POST. Usa POST /api/migrate-columnar-payment-split.',
    });
  });
});
