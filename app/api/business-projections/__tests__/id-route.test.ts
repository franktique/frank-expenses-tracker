/**
 * @jest-environment node
 */
const mockSql = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

import { DELETE, GET, PATCH, PUT } from '../[id]/route';
import {
  BODY,
  BREAKDOWN,
  ID,
  NOW,
  SAVED,
  dbRow,
  idContext,
  jsonRequest,
} from './fixtures';

const NOT_FOUND = {
  errorCode: 'SCENARIO_NOT_FOUND',
  message: 'El escenario no existe o fue eliminado',
  errorDetails: { id: ID },
};

beforeEach(() => {
  mockSql.mockReset();
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('GET /api/business-projections/[id]', () => {
  it('returns the scenario with its breakdown', async () => {
    mockSql.mockResolvedValueOnce([dbRow()]);
    const res = await GET(new Request('http://x'), idContext(ID));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ...SAVED, breakdown: BREAKDOWN });
  });

  it('answers 404 when the row does not exist', async () => {
    mockSql.mockResolvedValueOnce([]);
    const res = await GET(new Request('http://x'), idContext(ID));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual(NOT_FOUND);
  });

  it('answers 404 for a malformed id without querying', async () => {
    const res = await GET(new Request('http://x'), idContext('nope'));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      ...NOT_FOUND,
      errorDetails: { id: 'nope' },
    });
    expect(mockSql).not.toHaveBeenCalled();
  });
});

describe('PUT /api/business-projections/[id]', () => {
  const put = (body: unknown) => PUT(jsonRequest('PUT', body), idContext(ID));

  it('saves with revision + 1 and returns the breakdown', async () => {
    mockSql.mockResolvedValueOnce([
      { saved: dbRow({ revision: 3 }), current_revision: 2 },
    ]);

    const res = await put({ ...BODY, expectedRevision: 2 });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ...SAVED,
      revision: 3,
      breakdown: BREAKDOWN,
    });
    const values = mockSql.mock.calls[0].slice(1);
    expect(values[0]).toBe(ID);
    expect(values[values.length - 1]).toBe(2);
  });

  it('rejects an invalid body with 400 and writes nothing', async () => {
    const res = await put({ ...BODY, name: '   ', expectedRevision: 2 });

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      errorCode: 'VALIDATION_ERROR',
      message: 'Los datos del escenario no son válidos',
      errorDetails: {
        fields: [
          { path: 'name', code: 'NAME_REQUIRED', message: 'Escribe un nombre' },
        ],
      },
    });
    expect(mockSql).not.toHaveBeenCalled();
  });

  it('requires expectedRevision', async () => {
    const res = await put(BODY);

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      errorCode: 'VALIDATION_ERROR',
      message: 'Los datos del escenario no son válidos',
      errorDetails: {
        fields: [
          {
            path: 'expectedRevision',
            code: 'INVALID_REVISION',
            message: 'Debe ser un entero mayor o igual a 0',
          },
        ],
      },
    });
  });

  it('answers 404 when the scenario was deleted elsewhere', async () => {
    mockSql.mockResolvedValueOnce([{ saved: null, current_revision: null }]);
    const res = await put({ ...BODY, expectedRevision: 2 });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual(NOT_FOUND);
  });

  it('answers 409 with currentRevision on a stale save', async () => {
    mockSql.mockResolvedValueOnce([{ saved: null, current_revision: 5 }]);
    const res = await put({ ...BODY, expectedRevision: 2 });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      errorCode: 'REVISION_CONFLICT',
      message: 'Este escenario cambió desde que lo abriste',
      errorDetails: { currentRevision: 5 },
    });
  });
});

describe('PATCH /api/business-projections/[id]', () => {
  const patch = (body: unknown) =>
    PATCH(jsonRequest('PATCH', body), idContext(ID));

  it('renames with the trimmed name', async () => {
    mockSql.mockResolvedValueOnce([
      {
        saved: { id: ID, name: 'Nuevo', revision: 3, updated_at: NOW },
        current_revision: 2,
      },
    ]);

    const res = await patch({ name: '  Nuevo ', expectedRevision: 2 });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      id: ID,
      name: 'Nuevo',
      revision: 3,
      updatedAt: NOW,
    });
    expect(mockSql.mock.calls[0].slice(1)).toEqual([ID, 'Nuevo', ID, 2]);
  });

  it('rejects an empty name and a missing revision', async () => {
    const res = await patch({ name: '  ' });

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      errorCode: 'VALIDATION_ERROR',
      message: 'Los datos del escenario no son válidos',
      errorDetails: {
        fields: [
          { path: 'name', code: 'NAME_REQUIRED', message: 'Escribe un nombre' },
          {
            path: 'expectedRevision',
            code: 'INVALID_REVISION',
            message: 'Debe ser un entero mayor o igual a 0',
          },
        ],
      },
    });
  });

  it('rejects a name longer than 100 characters', async () => {
    const res = await patch({ name: 'x'.repeat(101), expectedRevision: 0 });

    expect(res.status).toBe(400);
    expect((await res.json()).errorDetails).toEqual({
      fields: [
        {
          path: 'name',
          code: 'NAME_TOO_LONG',
          message: 'Máximo 100 caracteres',
        },
      ],
    });
  });

  it('answers 404 and 409 from the single update statement', async () => {
    mockSql.mockResolvedValueOnce([{ saved: null, current_revision: null }]);
    const gone = await patch({ name: 'Nuevo', expectedRevision: 2 });
    expect(gone.status).toBe(404);
    expect(await gone.json()).toEqual(NOT_FOUND);

    mockSql.mockResolvedValueOnce([{ saved: null, current_revision: 4 }]);
    const stale = await patch({ name: 'Nuevo', expectedRevision: 2 });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toEqual({
      errorCode: 'REVISION_CONFLICT',
      message: 'Este escenario cambió desde que lo abriste',
      errorDetails: { currentRevision: 4 },
    });
  });
});

describe('DELETE /api/business-projections/[id]', () => {
  it('returns the deleted id', async () => {
    mockSql.mockResolvedValueOnce([{ id: ID }]);
    const res = await DELETE(new Request('http://x'), idContext(ID));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ deletedId: ID });
  });

  it('answers 404 when nothing was deleted', async () => {
    mockSql.mockResolvedValueOnce([]);
    const res = await DELETE(new Request('http://x'), idContext(ID));
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual(NOT_FOUND);
  });
});
