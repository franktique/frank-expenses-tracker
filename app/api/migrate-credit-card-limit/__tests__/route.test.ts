/**
 * @jest-environment node
 */
const mockSql = jest.fn();
const mockTestConnection = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
  testConnection: () => mockTestConnection(),
}));

import { DELETE, GET, POST } from '../route';

const ADD_COLUMN = 'ALTER TABLE credit_cards ADD COLUMN credit_limit BIGINT';
const ADD_CONSTRAINT =
  'ALTER TABLE credit_cards ADD CONSTRAINT check_valid_credit_limit CHECK (credit_limit IS NULL OR credit_limit >= 0)';
const DROP_CONSTRAINT =
  'ALTER TABLE credit_cards DROP CONSTRAINT check_valid_credit_limit';
const DROP_COLUMN = 'ALTER TABLE credit_cards DROP COLUMN credit_limit';

/** Un esquema que falla si se repite un ALTER, como lo haría Postgres. */
function schema(initial: { column: boolean; constraint: boolean }) {
  const state = { ...initial };
  mockSql.mockImplementation((strings: TemplateStringsArray) => {
    const text = strings.join('?').replace(/\s+/g, ' ').trim();
    if (text.includes('information_schema.columns')) {
      return Promise.resolve([{ exists: state.column }]);
    }
    if (text.includes('information_schema.table_constraints')) {
      return Promise.resolve([{ exists: state.constraint }]);
    }
    if (text === ADD_COLUMN) {
      if (state.column) return Promise.reject(new Error('column exists'));
      state.column = true;
    }
    if (text === ADD_CONSTRAINT) {
      if (!state.column) return Promise.reject(new Error('no column'));
      if (state.constraint)
        return Promise.reject(new Error('constraint exists'));
      state.constraint = true;
    }
    if (text === DROP_CONSTRAINT) state.constraint = false;
    if (text === DROP_COLUMN) state.column = false;
    if (text.includes('COUNT(*)')) {
      return Promise.resolve([{ count: 3, cards_with_credit_limit: 1 }]);
    }
    return Promise.resolve([]);
  });
  return state;
}

const statements = () =>
  mockSql.mock.calls.map((call) =>
    (call[0] as TemplateStringsArray).join('?').replace(/\s+/g, ' ').trim()
  );
const alters = () => statements().filter((s) => s.startsWith('ALTER'));

beforeEach(() => {
  mockSql.mockReset();
  mockTestConnection.mockReset();
  mockTestConnection.mockResolvedValue({ connected: true });
  jest.spyOn(console, 'log').mockImplementation(() => undefined);
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('GET /api/migrate-credit-card-limit', () => {
  it.each([
    [true, true, true],
    [true, false, false],
    [false, false, false],
  ])(
    'column %s and constraint %s: completed %s',
    async (column, constraint, completed) => {
      schema({ column, constraint });
      const res = await GET();
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        success: true,
        status: {
          credit_limit_column_exists: column,
          constraint_exists: constraint,
          migration_completed: completed,
        },
        message: 'Migration status retrieved successfully',
      });
    }
  );

  it('answers 500 when the database is unreachable', async () => {
    mockTestConnection.mockResolvedValue({ connected: false, error: 'down' });
    const res = await GET();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      success: false,
      message: 'Could not connect to the database: down',
    });
  });

  it('answers 500 with the error message when a query fails', async () => {
    mockSql.mockRejectedValue(new Error('boom'));
    const res = await GET();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ success: false, error: 'boom' });
  });
});

describe('POST /api/migrate-credit-card-limit', () => {
  it('adds the nullable BIGINT column and the non-negative CHECK in one transaction', async () => {
    schema({ column: false, constraint: false });
    const res = await POST();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      message: 'Credit card credit_limit migration completed successfully',
      results: { total_cards: 3, cards_with_credit_limit: 1 },
    });
    expect(alters()).toEqual([ADD_COLUMN, ADD_CONSTRAINT]);
    const all = statements();
    expect(all[0]).toBe('BEGIN');
    expect(all[all.length - 1]).toBe('COMMIT');
  });

  it('is idempotent: the second call issues no ALTER', async () => {
    schema({ column: false, constraint: false });
    await POST();
    mockSql.mockClear();

    const res = await POST();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      message: 'Credit card credit_limit migration completed successfully',
      results: { total_cards: 3, cards_with_credit_limit: 1 },
    });
    expect(alters()).toEqual([]);
  });

  it('adds only the constraint when the column already exists', async () => {
    schema({ column: true, constraint: false });
    const res = await POST();
    expect(res.status).toBe(200);
    expect(alters()).toEqual([ADD_CONSTRAINT]);
  });

  it('rolls back and answers 500 when a statement fails', async () => {
    mockSql.mockImplementation((strings: TemplateStringsArray) => {
      const text = strings.join('?').replace(/\s+/g, ' ').trim();
      if (text.includes('information_schema')) {
        return Promise.resolve([{ exists: false }]);
      }
      if (text === ADD_COLUMN) return Promise.reject(new Error('boom'));
      return Promise.resolve([]);
    });
    const res = await POST();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ success: false, error: 'boom' });
    const all = statements();
    expect(all).toContain('ROLLBACK');
    expect(all).not.toContain('COMMIT');
  });

  it('answers 500 when the database is unreachable', async () => {
    mockTestConnection.mockResolvedValue({ connected: false, error: 'down' });
    const res = await POST();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      success: false,
      message: 'Could not connect to the database: down',
    });
    expect(mockSql).not.toHaveBeenCalled();
  });
});

describe('DELETE /api/migrate-credit-card-limit', () => {
  it('drops the constraint, then the column', async () => {
    schema({ column: true, constraint: true });
    const res = await DELETE();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      success: true,
      message:
        'Credit card credit_limit migration rollback completed successfully',
    });
    expect(alters()).toEqual([DROP_CONSTRAINT, DROP_COLUMN]);
    const all = statements();
    expect(all[0]).toBe('BEGIN');
    expect(all[all.length - 1]).toBe('COMMIT');
  });

  it('issues no ALTER when nothing was migrated', async () => {
    schema({ column: false, constraint: false });
    const res = await DELETE();
    expect(res.status).toBe(200);
    expect(alters()).toEqual([]);
  });

  it('rolls back and answers 500 when a statement fails', async () => {
    mockSql.mockImplementation((strings: TemplateStringsArray) => {
      const text = strings.join('?').replace(/\s+/g, ' ').trim();
      if (text.includes('information_schema')) {
        return Promise.resolve([{ exists: true }]);
      }
      if (text === DROP_CONSTRAINT) return Promise.reject(new Error('boom'));
      return Promise.resolve([]);
    });
    const res = await DELETE();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ success: false, error: 'boom' });
    expect(statements()).toContain('ROLLBACK');
  });
});
