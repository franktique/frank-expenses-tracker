/**
 * @jest-environment node
 */
import { POST } from '../route';
import { sql } from '@/lib/db';

jest.mock('@/lib/db', () => ({ sql: jest.fn() }));

const sqlMock = sql as unknown as jest.Mock;

describe('POST /api/migrate-tipo-gasto-desc-ley', () => {
  beforeEach(() => {
    sqlMock.mockReset();
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => jest.restoreAllMocks());

  it('replaces the constraint in one statement that allows DL', async () => {
    sqlMock.mockResolvedValue([]);

    const response = await POST();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      success: true,
      message: 'Constraint updated successfully',
    });
    expect(sqlMock).toHaveBeenCalledTimes(1);
    expect(sqlMock.mock.calls[0][0].join('').replace(/\s+/g, ' ').trim()).toBe(
      "ALTER TABLE categories DROP CONSTRAINT IF EXISTS check_valid_tipo_gasto, ADD CONSTRAINT check_valid_tipo_gasto CHECK (tipo_gasto IN ('F', 'V', 'SF', 'E', 'DL'))"
    );
  });

  it('returns 500 with the database error', async () => {
    sqlMock.mockRejectedValue(new Error('boom'));

    const response = await POST();

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      success: false,
      message: 'Migration failed: boom',
    });
  });
});
