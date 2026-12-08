/**
 * @jest-environment node
 */
import { parsePlanId } from '../api-errors';

const mockSql = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

import { bumpRevision } from '../db';

const PLAN_ID = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b';

describe('bumpRevision', () => {
  beforeEach(() => mockSql.mockReset());

  it('marca conflict=true cuando baseRevision difiere de la revisión previa', async () => {
    mockSql.mockResolvedValueOnce([{ revision: 8, previous_revision: 7 }]);
    const result = await bumpRevision(PLAN_ID, 5);
    expect(result).toEqual({ revision: 8, conflict: true });
  });

  it('marca conflict=false cuando baseRevision coincide', async () => {
    mockSql.mockResolvedValueOnce([{ revision: 8, previous_revision: 7 }]);
    const result = await bumpRevision(PLAN_ID, 7);
    expect(result).toEqual({ revision: 8, conflict: false });
  });

  it('devuelve null si el plan no existe', async () => {
    mockSql.mockResolvedValueOnce([]);
    expect(await bumpRevision(PLAN_ID, 0)).toBeNull();
  });
});

describe('parsePlanId', () => {
  it('rechaza un no-UUID con 404 PLAN_NOT_FOUND', async () => {
    const parsed = parsePlanId('no-es-uuid');
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.response.status).toBe(404);
      expect((await parsed.response.json()).code).toBe('PLAN_NOT_FOUND');
    }
  });

  it('acepta un UUID válido', () => {
    expect(parsePlanId(PLAN_ID)).toEqual({ ok: true, id: PLAN_ID });
  });
});
