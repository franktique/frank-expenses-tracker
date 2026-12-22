/**
 * @jest-environment node
 */
const mockSql = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

import { POST as duplicatePlan } from '../[id]/duplicate/route';

const SOURCE_ID = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b';

const planRow = (over: Record<string, unknown> = {}) => ({
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  name: 'Proyección 2027 (copia)',
  start_month_key: 24324,
  month_count: 12,
  initial_balance: '1500000.00',
  view_state: { collapsedYears: [2027] },
  revision: 0,
  updated_at: new Date('2026-12-08T00:00:00Z'),
  ...over,
});

type Handler = (text: string, values: unknown[]) => unknown;
function routeSql(handler: Handler) {
  mockSql.mockImplementation((strings: TemplateStringsArray, ...values) =>
    Promise.resolve(handler(strings.join('?'), values))
  );
}

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const req = (body?: unknown) =>
  new Request('http://t/api', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const copyCall = () =>
  mockSql.mock.calls.find((c) =>
    (c[0] as TemplateStringsArray)
      .join('?')
      .includes('INSERT INTO columnar_plans')
  )!;
const copyText = () => (copyCall()[0] as TemplateStringsArray).join('?');

const handler =
  (existing: string[], insert: unknown[] = [planRow()]): Handler =>
  (text) => {
    if (text.includes('INSERT INTO columnar_plans')) return insert;
    if (text.includes('FROM columnar_plans')) {
      return [
        { id: SOURCE_ID, name: 'Proyección 2027' },
        ...existing.map((name, i) => ({ id: `other-${i}`, name })),
      ];
    }
    return [];
  };

beforeEach(() => mockSql.mockReset());

describe('POST /api/columnar-plans/[id]/duplicate', () => {
  it('copia el plan completo en una sola sentencia con IDs nuevos', async () => {
    routeSql(handler([]));
    const res = await duplicatePlan(req({}), ctx(SOURCE_ID));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.plan.name).toBe('Proyección 2027 (copia)');
    expect(body.plan.initialBalance).toBe('1500000.00');
    expect(body.plan.viewState).toEqual({ collapsedYears: [2027] });
    expect(body.plan.revision).toBe(0);

    const text = copyText();
    // Meses, saldo inicial y view_state viajan en el INSERT del plan.
    expect(text).toMatch(/start_month_key/);
    expect(text).toMatch(/month_count/);
    expect(text).toMatch(/initial_balance/);
    expect(text).toMatch(/view_state/);
    // Subgrupos, filas y celdas en la misma sentencia (todo o nada).
    expect(text).toContain('INSERT INTO columnar_plan_subgroups');
    expect(text).toContain('INSERT INTO columnar_plan_rows');
    expect(text).toContain('INSERT INTO columnar_plan_cells');
    expect(text).toMatch(/row_id, month_key, payment_type, amount/);
    expect(text).toMatch(/c\.month_key, c\.payment_type, c\.amount/);
    expect(text).toMatch(/is_hidden/);
    expect(text).toMatch(/r\.is_hidden,\s+r\.initial_balance/);
    // IDs nuevos para filas y subgrupos; el plan nuevo es distinto del origen.
    expect(text).toContain('gen_random_uuid()');
    const values = copyCall().slice(1) as unknown[];
    const newPlanId = values.find(
      (v) =>
        typeof v === 'string' && /^[0-9a-f-]{36}$/.test(v) && v !== SOURCE_ID
    );
    expect(newPlanId).toBeDefined();
    expect(values).toContain(SOURCE_ID);
  });

  it('nunca modifica el original (solo lee del plan origen)', async () => {
    routeSql(handler([]));
    await duplicatePlan(req({}), ctx(SOURCE_ID));
    const all = mockSql.mock.calls.map((c) =>
      (c[0] as TemplateStringsArray).join('?')
    );
    for (const text of all) {
      expect(text).not.toMatch(/\b(UPDATE|DELETE)\b/);
    }
  });

  it('propone "(copia)" y luego "(copia 2)" si ya existe', async () => {
    routeSql(handler(['Proyección 2027 (copia)']));
    await duplicatePlan(req(), ctx(SOURCE_ID));
    expect(copyCall().slice(1)).toContain('Proyección 2027 (copia 2)');
  });

  it('recorta la base a 80 caracteres con el sufijo', async () => {
    const long = 'x'.repeat(80);
    mockSql.mockImplementation((strings: TemplateStringsArray) => {
      const text = strings.join('?');
      if (text.includes('INSERT INTO columnar_plans'))
        return Promise.resolve([planRow()]);
      return Promise.resolve([{ id: SOURCE_ID, name: long }]);
    });
    await duplicatePlan(req({}), ctx(SOURCE_ID));
    const name = (copyCall().slice(1) as unknown[]).find(
      (v) => typeof v === 'string' && v.endsWith(' (copia)')
    ) as string;
    expect(name).toHaveLength(80);
  });

  it('usa el nombre explícito', async () => {
    routeSql(handler([], [planRow({ name: 'Escenario optimista' })]));
    const res = await duplicatePlan(
      req({ name: '  Escenario optimista ' }),
      ctx(SOURCE_ID)
    );
    expect(res.status).toBe(201);
    expect(copyCall().slice(1)).toContain('Escenario optimista');
  });

  it('409 NAME_TAKEN si el nombre explícito ya existe', async () => {
    routeSql(handler(['Escenario optimista'], []));
    const res = await duplicatePlan(
      req({ name: 'escenario OPTIMISTA' }),
      ctx(SOURCE_ID)
    );
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({
      code: 'NAME_TAKEN',
      field: 'name',
    });
  });

  it('409 NAME_TAKEN si la unicidad falla en la BD', async () => {
    routeSql(handler([], []));
    const res = await duplicatePlan(req({ name: 'Otro' }), ctx(SOURCE_ID));
    expect(res.status).toBe(409);
  });

  it('400 VALIDATION con nombre vacío', async () => {
    routeSql(handler([]));
    const res = await duplicatePlan(req({ name: '   ' }), ctx(SOURCE_ID));
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('VALIDATION');
  });

  it('404 si el plan origen no existe o el id es inválido', async () => {
    routeSql(() => []);
    const res = await duplicatePlan(req({}), ctx(SOURCE_ID));
    expect(res.status).toBe(404);
    const bad = await duplicatePlan(req({}), ctx('no-uuid'));
    expect(bad.status).toBe(404);
  });
});
