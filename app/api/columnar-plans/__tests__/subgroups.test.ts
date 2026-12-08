/**
 * @jest-environment node
 */
const mockSql = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

import { POST } from '../[id]/subgroups/route';
import { DELETE, PATCH } from '../[id]/subgroups/[subgroupId]/route';

const PLAN_ID = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b';
const SG_ID = '44444444-4444-4444-8444-444444444444';
const planCtx = { params: Promise.resolve({ id: PLAN_ID }) };
const sgCtx = {
  params: Promise.resolve({ id: PLAN_ID, subgroupId: SG_ID }),
};

const req = (method: string, body?: unknown, qs = '') =>
  new Request(`http://t/api/subgroups${qs}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const sgRow = (over: Record<string, unknown> = {}) => ({
  id: SG_ID,
  name: 'Hogar',
  display_order: 0,
  revision: 3,
  previous_revision: 2,
  ...over,
});

const textOf = (i = 0) =>
  (mockSql.mock.calls[i][0] as TemplateStringsArray).join('?');

beforeEach(() => mockSql.mockReset());

describe('POST /subgroups', () => {
  it('crea el subgrupo, normaliza el nombre y sube la revisión', async () => {
    mockSql.mockResolvedValue([sgRow()]);
    const res = await POST(
      req('POST', { baseRevision: 2, name: '  Hogar ' }),
      planCtx
    );
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({
      subgroup: { id: SG_ID, name: 'Hogar', displayOrder: 0 },
      revision: 3,
      conflict: false,
    });
    expect(textOf()).toMatch(/revision = p\.revision \+ 1/);
    expect(mockSql.mock.calls[0].slice(1)).toEqual(
      expect.arrayContaining(['Hogar', 'hogar'])
    );
  });

  it('409 NAME_TAKEN con nombre repetido en el plan', async () => {
    mockSql.mockRejectedValue(
      Object.assign(new Error('dup'), { code: '23505' })
    );
    const res = await POST(
      req('POST', { baseRevision: 2, name: 'hogar' }),
      planCtx
    );
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({
      code: 'NAME_TAKEN',
      field: 'name',
    });
  });

  it('400 con nombre vacío o de más de 60; 404 si el plan no existe', async () => {
    for (const name of ['  ', 'x'.repeat(61)]) {
      const res = await POST(req('POST', { baseRevision: 2, name }), planCtx);
      expect(res.status).toBe(400);
    }
    expect(mockSql).not.toHaveBeenCalled();
    mockSql.mockResolvedValue([]);
    const res = await POST(
      req('POST', { baseRevision: 2, name: 'Hogar' }),
      planCtx
    );
    expect((await res.json()).code).toBe('PLAN_NOT_FOUND');
  });
});

describe('PATCH /subgroups/[subgroupId]', () => {
  it('renombra sin compararse consigo mismo (UPDATE acotado a su propio id)', async () => {
    mockSql.mockResolvedValue([sgRow({ name: 'Casa' })]);
    const res = await PATCH(
      req('PATCH', { baseRevision: 2, name: ' Casa ' }),
      sgCtx
    );
    expect(res.status).toBe(200);
    expect((await res.json()).subgroup.name).toBe('Casa');
    // Sin pre-chequeo de duplicados: solo la BD compara contra OTROS subgrupos,
    // así que renombrar "Hogar" → "hogar" (mismo normalizado) no choca.
    expect(mockSql).toHaveBeenCalledTimes(1);
    expect(textOf()).toMatch(/WHERE s\.id = \?::uuid AND s\.plan_id/);
  });

  it('cambia displayOrder y 409 NAME_TAKEN contra otro subgrupo', async () => {
    mockSql.mockResolvedValueOnce([sgRow({ display_order: 4 })]);
    let res = await PATCH(
      req('PATCH', { baseRevision: 2, displayOrder: 4 }),
      sgCtx
    );
    expect((await res.json()).subgroup.displayOrder).toBe(4);

    mockSql.mockRejectedValueOnce(
      Object.assign(new Error('dup'), { code: '23505' })
    );
    res = await PATCH(req('PATCH', { baseRevision: 2, name: 'Otro' }), sgCtx);
    expect(res.status).toBe(409);
  });

  it('404 SUBGROUP_NOT_FOUND', async () => {
    mockSql.mockResolvedValue([]);
    const res = await PATCH(req('PATCH', { baseRevision: 2 }), sgCtx);
    expect((await res.json()).code).toBe('SUBGROUP_NOT_FOUND');
  });
});

describe('DELETE /subgroups/[subgroupId]', () => {
  it('borra el subgrupo; las filas quedan sin subgrupo por la FK (SET NULL)', async () => {
    mockSql.mockResolvedValue([{ revision: 5, previous_revision: 4 }]);
    const res = await DELETE(
      req('DELETE', undefined, '?baseRevision=4'),
      sgCtx
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ revision: 5, conflict: false });
    expect(textOf()).toMatch(/DELETE FROM columnar_plan_subgroups/);
    expect(textOf()).toMatch(/revision = p\.revision \+ 1/);
    // No se borran filas: solo el subgrupo.
    expect(textOf()).not.toMatch(/DELETE FROM columnar_plan_rows/);
  });

  it('404 SUBGROUP_NOT_FOUND y 400 sin baseRevision', async () => {
    mockSql.mockResolvedValue([]);
    let res = await DELETE(req('DELETE', undefined, '?baseRevision=4'), sgCtx);
    expect((await res.json()).code).toBe('SUBGROUP_NOT_FOUND');
    res = await DELETE(req('DELETE'), sgCtx);
    expect(res.status).toBe(400);
  });
});
