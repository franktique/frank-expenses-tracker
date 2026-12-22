/**
 * @jest-environment node
 */
const mockSql = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

import { POST } from '../[id]/rows/route';
import { DELETE, PATCH } from '../[id]/rows/[rowId]/route';
import { PUT } from '../[id]/rows/order/route';

const PLAN_ID = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b';
const ROW_ID = '11111111-1111-4111-8111-111111111111';
const ROW_2 = '22222222-2222-4222-8222-222222222222';
const CAT_ID = '33333333-3333-4333-8333-333333333333';
const SG_ID = '44444444-4444-4444-8444-444444444444';
const planCtx = { params: Promise.resolve({ id: PLAN_ID }) };
const rowCtx = { params: Promise.resolve({ id: PLAN_ID, rowId: ROW_ID }) };

type Handler = (text: string, values: unknown[]) => unknown[] | Error;

/** Enruta cada sentencia según su texto; devuelve [] si nadie la maneja. */
function route(handlers: Record<string, Handler>) {
  mockSql.mockImplementation(
    async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const text = strings.join('?');
      for (const [re, h] of Object.entries(handlers)) {
        if (new RegExp(re).test(text)) {
          const out = h(text, values);
          if (out instanceof Error) throw out;
          return out;
        }
      }
      return [];
    }
  );
}

const written = (re: RegExp) =>
  mockSql.mock.calls.find((c) =>
    re.test((c[0] as TemplateStringsArray).join('?'))
  );

const rowRecord = (over: Record<string, unknown> = {}) => ({
  id: ROW_ID,
  section: 'income',
  name: 'Prima',
  category_id: null,
  subgroup_id: null,
  display_order: 3,
  is_hidden: false,
  initial_balance: '0.00',
  revision: 5,
  previous_revision: 4,
  ...over,
});

const uniqueViolation = (constraint: string) =>
  Object.assign(new Error('duplicate key'), { code: '23505', constraint });

const req = (method: string, body?: unknown, qs = '') =>
  new Request(`http://t/api/rows${qs}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

beforeEach(() => mockSql.mockReset());

describe('POST /rows', () => {
  it('crea un ingreso con nombre normalizado y sube la revisión en la misma sentencia', async () => {
    route({
      'FROM columnar_plans WHERE id = \\?::uuid\\s*$': () => [{ id: PLAN_ID }],
      'INSERT INTO columnar_plan_rows': () => [rowRecord()],
    });
    const res = await POST(
      req('POST', { baseRevision: 4, section: 'income', name: '  Prima  ' }),
      planCtx
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body).toMatchObject({
      revision: 5,
      conflict: false,
      row: { id: ROW_ID, section: 'income', name: 'Prima', isHidden: false },
    });
    const call = written(/INSERT INTO columnar_plan_rows/)!;
    const text = (call[0] as TemplateStringsArray).join('?');
    expect(text).toMatch(/revision = p\.revision \+ 1/);
    expect(text).toMatch(/updated_at = now\(\)/);
    expect(call.slice(1)).toContain('prima');
    expect(call.slice(1)).toContain('Prima');
  });

  it('crea un ahorro y marca conflict cuando baseRevision no coincide', async () => {
    route({
      'FROM columnar_plans WHERE id = \\?::uuid\\s*$': () => [{ id: PLAN_ID }],
      'INSERT INTO columnar_plan_rows': () => [
        rowRecord({ section: 'saving', name: 'Fondo' }),
      ],
    });
    const res = await POST(
      req('POST', { baseRevision: 1, section: 'saving', name: 'Fondo' }),
      planCtx
    );
    expect((await res.json()).conflict).toBe(true);
  });

  it('crea una fila de gasto desde categoryId usando el nombre de la categoría', async () => {
    route({
      'FROM columnar_plans WHERE id = \\?::uuid\\s*$': () => [{ id: PLAN_ID }],
      'FROM categories': () => [{ id: CAT_ID, name: 'Mercado' }],
      'FROM columnar_plan_subgroups': () => [{ id: SG_ID }],
      'INSERT INTO columnar_plan_rows': () => [
        rowRecord({
          section: 'expense',
          name: 'Mercado',
          category_id: CAT_ID,
          subgroup_id: SG_ID,
        }),
      ],
    });
    const res = await POST(
      req('POST', {
        baseRevision: 4,
        section: 'expense',
        categoryId: CAT_ID,
        subgroupId: SG_ID,
      }),
      planCtx
    );
    expect(res.status).toBe(201);
    expect((await res.json()).row).toMatchObject({
      section: 'expense',
      categoryId: CAT_ID,
      subgroupId: SG_ID,
      categoryDeleted: false,
    });
    expect(written(/INSERT INTO columnar_plan_rows/)!.slice(1)).toContain(
      'Mercado'
    );
  });

  it('409 NAME_TAKEN cuando " salario " choca con "Salario" en la misma sección', async () => {
    route({
      'FROM columnar_plans WHERE id = \\?::uuid\\s*$': () => [{ id: PLAN_ID }],
      'INSERT INTO columnar_plan_rows': () =>
        uniqueViolation('uq_columnar_plan_rows_section_name'),
    });
    const res = await POST(
      req('POST', { baseRevision: 4, section: 'income', name: ' salario ' }),
      planCtx
    );
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({
      code: 'NAME_TAKEN',
      field: 'name',
    });
    // La normalización que llega a la BD es la que usa el índice único.
    expect(written(/INSERT INTO columnar_plan_rows/)!.slice(1)).toContain(
      'salario'
    );
  });

  it('permite el mismo nombre en otra sección (el índice es por sección)', async () => {
    route({
      'FROM columnar_plans WHERE id = \\?::uuid\\s*$': () => [{ id: PLAN_ID }],
      'INSERT INTO columnar_plan_rows': (_t, values) => {
        // La sección viaja como parámetro: el índice único incluye `section`.
        expect(values).toContain('saving');
        return [rowRecord({ section: 'saving', name: 'Salario' })];
      },
    });
    const res = await POST(
      req('POST', { baseRevision: 4, section: 'saving', name: 'Salario' }),
      planCtx
    );
    expect(res.status).toBe(201);
  });

  it('409 CATEGORY_ALREADY_IN_PLAN si la categoría ya tiene fila', async () => {
    route({
      'FROM columnar_plans WHERE id = \\?::uuid\\s*$': () => [{ id: PLAN_ID }],
      'FROM categories': () => [{ id: CAT_ID, name: 'Mercado' }],
      'INSERT INTO columnar_plan_rows': () =>
        uniqueViolation('uq_columnar_plan_rows_category'),
    });
    const res = await POST(
      req('POST', { baseRevision: 4, section: 'expense', categoryId: CAT_ID }),
      planCtx
    );
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('CATEGORY_ALREADY_IN_PLAN');
  });

  it('400 con nombre vacío o de más de 60 caracteres, sin tocar la BD', async () => {
    for (const name of ['   ', 'x'.repeat(61)]) {
      const res = await POST(
        req('POST', { baseRevision: 4, section: 'income', name }),
        planCtx
      );
      expect(res.status).toBe(400);
      expect((await res.json()).field).toBe('name');
    }
    expect(mockSql).not.toHaveBeenCalled();
  });

  it('404 PLAN_NOT_FOUND / SUBGROUP_NOT_FOUND / 400 categoría inexistente', async () => {
    route({});
    let res = await POST(
      req('POST', { baseRevision: 0, section: 'income', name: 'A' }),
      planCtx
    );
    expect((await res.json()).code).toBe('PLAN_NOT_FOUND');

    route({
      'FROM columnar_plans WHERE id = \\?::uuid\\s*$': () => [{ id: PLAN_ID }],
    });
    res = await POST(
      req('POST', { baseRevision: 0, section: 'expense', categoryId: CAT_ID }),
      planCtx
    );
    expect(res.status).toBe(400);
    expect((await res.json()).field).toBe('categoryId');

    route({
      'FROM columnar_plans WHERE id = \\?::uuid\\s*$': () => [{ id: PLAN_ID }],
      'FROM categories': () => [{ id: CAT_ID, name: 'Mercado' }],
    });
    res = await POST(
      req('POST', {
        baseRevision: 0,
        section: 'expense',
        categoryId: CAT_ID,
        subgroupId: SG_ID,
      }),
      planCtx
    );
    expect((await res.json()).code).toBe('SUBGROUP_NOT_FOUND');
  });
});

describe('PATCH /rows/[rowId]', () => {
  const existing = (section: string) => ({
    'SELECT id, section FROM columnar_plan_rows': () => [
      { id: ROW_ID, section },
    ],
  });

  it('400 si se envía name para una fila de gasto', async () => {
    route(existing('expense'));
    const res = await PATCH(
      req('PATCH', { baseRevision: 4, name: 'Otro' }),
      rowCtx
    );
    expect(res.status).toBe(400);
    expect((await res.json()).field).toBe('name');
    expect(written(/UPDATE columnar_plan_rows/)).toBeUndefined();
  });

  it('renombra un ingreso (name_normalized + revisión en la misma sentencia)', async () => {
    route({
      ...existing('income'),
      'UPDATE columnar_plan_rows': () => [rowRecord({ name: 'Bono' })],
    });
    const res = await PATCH(
      req('PATCH', { baseRevision: 4, name: ' Bono ' }),
      rowCtx
    );
    expect(res.status).toBe(200);
    expect((await res.json()).row.name).toBe('Bono');
    const call = written(/UPDATE columnar_plan_rows/)!;
    expect((call[0] as TemplateStringsArray).join('?')).toMatch(
      /revision = p\.revision \+ 1/
    );
    expect(call.slice(1)).toEqual(expect.arrayContaining(['Bono', 'bono']));
  });

  it('409 NAME_TAKEN al renombrar a un nombre existente', async () => {
    route({
      ...existing('income'),
      'UPDATE columnar_plan_rows': () =>
        uniqueViolation('uq_columnar_plan_rows_section_name'),
    });
    const res = await PATCH(
      req('PATCH', { baseRevision: 4, name: 'Salario' }),
      rowCtx
    );
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('NAME_TAKEN');
  });

  it('guarda el saldo inicial de una fila de ahorro', async () => {
    route({
      ...existing('saving'),
      'UPDATE columnar_plan_rows': () => [
        rowRecord({
          section: 'saving',
          name: 'Fondo',
          initial_balance: '2500000.50',
        }),
      ],
    });
    const res = await PATCH(
      req('PATCH', { baseRevision: 4, initialBalance: '2500000.50' }),
      rowCtx
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      row: {
        id: ROW_ID,
        section: 'saving',
        name: 'Fondo',
        categoryId: null,
        categoryDeleted: false,
        subgroupId: null,
        displayOrder: 3,
        isHidden: false,
        initialBalance: '2500000.50',
      },
      revision: 5,
      conflict: false,
    });
    const call = written(/UPDATE columnar_plan_rows/)!;
    expect((call[0] as TemplateStringsArray).join('?')).toContain(
      'initial_balance = COALESCE(?::numeric, r.initial_balance)'
    );
    expect(call.slice(1)).toContain('2500000.50');
  });

  it.each(['income', 'expense'])(
    '400 al poner saldo inicial en una fila de %s',
    async (section) => {
      route(existing(section));
      const res = await PATCH(
        req('PATCH', { baseRevision: 4, initialBalance: '100' }),
        rowCtx
      );
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({
        error: 'Solo las filas de Ahorros admiten saldo inicial',
        code: 'VALIDATION',
        field: 'initialBalance',
      });
      expect(written(/UPDATE columnar_plan_rows/)).toBeUndefined();
    }
  );

  it('oculta una fila (isHidden) sin tocar el subgrupo', async () => {
    route({
      ...existing('expense'),
      'UPDATE columnar_plan_rows': () => [
        rowRecord({ section: 'expense', is_hidden: true }),
      ],
    });
    const res = await PATCH(
      req('PATCH', { baseRevision: 4, isHidden: true }),
      rowCtx
    );
    expect((await res.json()).row.isHidden).toBe(true);
    const values = written(/UPDATE columnar_plan_rows/)!.slice(1);
    // subgroupProvided = false → el CASE conserva el valor actual.
    expect(values).toContain(false);
    expect(values).toContain(true);
  });

  it('asigna y quita subgrupo; valida que exista y que la fila sea de gasto', async () => {
    route({
      ...existing('expense'),
      'FROM columnar_plan_subgroups': () => [{ id: SG_ID }],
      'UPDATE columnar_plan_rows': () => [
        rowRecord({ section: 'expense', subgroup_id: SG_ID }),
      ],
    });
    let res = await PATCH(
      req('PATCH', { baseRevision: 4, subgroupId: SG_ID }),
      rowCtx
    );
    expect((await res.json()).row.subgroupId).toBe(SG_ID);

    route({
      ...existing('expense'),
      'UPDATE columnar_plan_rows': () => [
        rowRecord({ section: 'expense', subgroup_id: null }),
      ],
    });
    res = await PATCH(
      req('PATCH', { baseRevision: 4, subgroupId: null }),
      rowCtx
    );
    expect((await res.json()).row.subgroupId).toBeNull();

    route(existing('expense'));
    res = await PATCH(
      req('PATCH', { baseRevision: 4, subgroupId: SG_ID }),
      rowCtx
    );
    expect((await res.json()).code).toBe('SUBGROUP_NOT_FOUND');

    route(existing('income'));
    res = await PATCH(
      req('PATCH', { baseRevision: 4, subgroupId: SG_ID }),
      rowCtx
    );
    expect(res.status).toBe(400);
  });

  it('404 ROW_NOT_FOUND', async () => {
    route({});
    const res = await PATCH(req('PATCH', { baseRevision: 4 }), rowCtx);
    expect((await res.json()).code).toBe('ROW_NOT_FOUND');
  });
});

describe('DELETE /rows/[rowId]', () => {
  it('quita la fila (las celdas caen por CASCADE) y sube la revisión', async () => {
    route({
      'DELETE FROM columnar_plan_rows': () => [
        { revision: 6, previous_revision: 5 },
      ],
    });
    const res = await DELETE(
      req('DELETE', undefined, '?baseRevision=5'),
      rowCtx
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ revision: 6, conflict: false });
    const text = (
      written(/DELETE FROM columnar_plan_rows/)![0] as TemplateStringsArray
    ).join('?');
    expect(text).toMatch(/revision = p\.revision \+ 1/);
    // No hay un DELETE explícito de celdas: lo hace la FK.
    expect(written(/DELETE FROM columnar_plan_cells/)).toBeUndefined();
  });

  it('404 ROW_NOT_FOUND y 400 sin baseRevision', async () => {
    route({});
    let res = await DELETE(req('DELETE', undefined, '?baseRevision=5'), rowCtx);
    expect((await res.json()).code).toBe('ROW_NOT_FOUND');
    res = await DELETE(req('DELETE'), rowCtx);
    expect(res.status).toBe(400);
  });
});

describe('PUT /rows/order', () => {
  it('reordena y reasigna subgrupos en un único lote', async () => {
    route({
      'SELECT id FROM columnar_plans': () => [{ id: PLAN_ID }],
      'SELECT id, section FROM columnar_plan_rows': () => [
        { id: ROW_ID, section: 'expense' },
        { id: ROW_2, section: 'expense' },
      ],
      'SELECT id FROM columnar_plan_subgroups': () => [{ id: SG_ID }],
      'UPDATE columnar_plan_rows': () => [
        { revision: 8, previous_revision: 7, updated_count: 2 },
      ],
    });
    const res = await PUT(
      req('PUT', {
        baseRevision: 7,
        items: [
          { rowId: ROW_2, displayOrder: 0, subgroupId: SG_ID },
          { rowId: ROW_ID, displayOrder: 1, subgroupId: null },
        ],
      }),
      planCtx
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ revision: 8, conflict: false });
    const updates = mockSql.mock.calls.filter((c) =>
      /UPDATE columnar_plan_rows/.test((c[0] as TemplateStringsArray).join('?'))
    );
    expect(updates).toHaveLength(1);
    const values = updates[0].slice(1);
    expect(values).toEqual(
      expect.arrayContaining([
        [ROW_2, ROW_ID],
        [0, 1],
        [SG_ID, ''],
      ])
    );
  });

  it('404 ROW_NOT_FOUND si una fila es de otro plan y 400 si un ingreso trae subgrupo', async () => {
    route({
      'SELECT id FROM columnar_plans': () => [{ id: PLAN_ID }],
      'SELECT id, section FROM columnar_plan_rows': () => [
        { id: ROW_ID, section: 'income' },
      ],
    });
    let res = await PUT(
      req('PUT', {
        baseRevision: 1,
        items: [{ rowId: ROW_2, displayOrder: 0, subgroupId: null }],
      }),
      planCtx
    );
    expect((await res.json()).code).toBe('ROW_NOT_FOUND');
    res = await PUT(
      req('PUT', {
        baseRevision: 1,
        items: [{ rowId: ROW_ID, displayOrder: 0, subgroupId: SG_ID }],
      }),
      planCtx
    );
    expect(res.status).toBe(400);
    expect(written(/UPDATE columnar_plan_rows/)).toBeUndefined();
  });
});
