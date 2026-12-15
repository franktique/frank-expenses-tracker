/**
 * @jest-environment node
 */
const mockSql = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

import { POST } from '../[id]/duplicate/route';
import { BREAKDOWN, ID, ID_B, SAVED, dbRow, idContext } from './fixtures';

beforeEach(() => mockSql.mockReset());

describe('POST /api/business-projections/[id]/duplicate', () => {
  it('creates a revision 0 copy named "<nombre> (copia)"', async () => {
    mockSql
      .mockResolvedValueOnce([dbRow()])
      .mockResolvedValueOnce([
        dbRow({ id: ID_B, name: 'Meta agresiva (copia)', revision: 0 }),
      ]);

    const res = await POST(new Request('http://x'), idContext(ID));

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({
      ...SAVED,
      id: ID_B,
      name: 'Meta agresiva (copia)',
      revision: 0,
      breakdown: BREAKDOWN,
    });
    expect(mockSql.mock.calls[1][1]).toBe('Meta agresiva (copia)');
  });

  it('answers 404 when the source does not exist', async () => {
    mockSql.mockResolvedValueOnce([]);

    const res = await POST(new Request('http://x'), idContext(ID));

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      errorCode: 'SCENARIO_NOT_FOUND',
      message: 'El escenario no existe o fue eliminado',
      errorDetails: { id: ID },
    });
    expect(mockSql).toHaveBeenCalledTimes(1);
  });
});
