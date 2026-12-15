/**
 * @jest-environment node
 */
const mockSql = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

import { DELETE, GET, POST } from '../route';

type Handler = (text: string) => unknown;
function routeSql(handler: Handler) {
  mockSql.mockImplementation((strings: TemplateStringsArray) =>
    Promise.resolve(handler(strings.join('?')))
  );
}

const statements = () =>
  mockSql.mock.calls.map((call) =>
    (call[0] as TemplateStringsArray).join('?').replace(/\s+/g, ' ').trim()
  );

const existsCheck =
  (exists: boolean): Handler =>
  (text) =>
    text.includes('to_regclass') ? [{ exists }] : [];

const INTERNAL_ERROR_BODY = {
  errorCode: 'INTERNAL_ERROR',
  message: 'Error interno del servidor',
  errorDetails: {},
};

beforeEach(() => {
  mockSql.mockReset();
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('GET /api/migrate-business-projections', () => {
  it('reports migrated when the table exists', async () => {
    routeSql(existsCheck(true));
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      status: 'migrated',
      tables: ['business_projection_scenarios'],
    });
  });

  it('reports not_migrated when the table is missing', async () => {
    routeSql(existsCheck(false));
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'not_migrated', tables: [] });
  });

  it('answers INTERNAL_ERROR when the query fails', async () => {
    mockSql.mockRejectedValue(new Error('boom'));
    const res = await GET();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual(INTERNAL_ERROR_BODY);
  });
});

describe('POST /api/migrate-business-projections', () => {
  it('creates the table and index the first time', async () => {
    routeSql(existsCheck(false));
    const res = await POST();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, created: true });
    const sqlTexts = statements();
    expect(
      sqlTexts.some((t) =>
        t.startsWith('CREATE TABLE IF NOT EXISTS business_projection_scenarios')
      )
    ).toBe(true);
    expect(
      sqlTexts.some((t) =>
        t.startsWith(
          'CREATE INDEX IF NOT EXISTS idx_business_projection_scenarios_updated_at ON business_projection_scenarios (updated_at DESC)'
        )
      )
    ).toBe(true);
  });

  it('is idempotent: the second run reports created false', async () => {
    routeSql(existsCheck(true));
    const res = await POST();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, created: false });
    expect(
      statements().filter((t) => t.startsWith('CREATE TABLE IF NOT EXISTS'))
    ).toHaveLength(1);
  });

  it('declares every constraint of the data model', async () => {
    routeSql(existsCheck(false));
    await POST();
    const ddl = statements().find((t) => t.startsWith('CREATE TABLE')) ?? '';
    expect(ddl).toContain(
      'target_amount BIGINT NOT NULL CHECK (target_amount BETWEEN 1 AND 1000000000000)'
    );
    expect(ddl).toContain(
      'weeks_per_month NUMERIC(3,2) NOT NULL DEFAULT 4 CHECK (weeks_per_month BETWEEN 1 AND 5)'
    );
    expect(ddl).toContain(
      'days_per_week NUMERIC(3,2) NOT NULL DEFAULT 5 CHECK (days_per_week BETWEEN 1 AND 7)'
    );
    expect(ddl).toContain(
      'hours_per_day NUMERIC(4,2) NOT NULL DEFAULT 8 CHECK (hours_per_day BETWEEN 1 AND 24)'
    );
    expect(ddl).toContain("split_mode IN ('equal','percentage')");
    expect(ddl).toContain(
      "jsonb_typeof(streams) = 'array' AND jsonb_array_length(streams) BETWEEN 1 AND 20"
    );
    expect(ddl).toContain('char_length(btrim(name)) BETWEEN 1 AND 400');
    expect(ddl).toContain('revision INTEGER NOT NULL DEFAULT 0');
  });

  it('answers INTERNAL_ERROR when the DDL fails', async () => {
    routeSql((text) => {
      if (text.includes('to_regclass')) return [{ exists: false }];
      throw new Error('permission denied');
    });
    const res = await POST();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual(INTERNAL_ERROR_BODY);
  });
});

describe('DELETE /api/migrate-business-projections', () => {
  it('drops the index and table when they exist', async () => {
    routeSql(existsCheck(true));
    const res = await DELETE();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, dropped: true });
    const sqlTexts = statements();
    expect(sqlTexts).toContain(
      'DROP INDEX IF EXISTS idx_business_projection_scenarios_updated_at'
    );
    expect(sqlTexts).toContain(
      'DROP TABLE IF EXISTS business_projection_scenarios'
    );
  });

  it('reports dropped false when there was nothing to drop', async () => {
    routeSql(existsCheck(false));
    const res = await DELETE();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, dropped: false });
  });

  it('answers INTERNAL_ERROR when the rollback fails', async () => {
    mockSql.mockRejectedValue(new Error('boom'));
    const res = await DELETE();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual(INTERNAL_ERROR_BODY);
  });
});
