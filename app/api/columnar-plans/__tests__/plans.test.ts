/**
 * @jest-environment node
 */
const mockSql = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

import { GET as listPlans, POST as createPlan } from '../route';
import {
  DELETE as deletePlan,
  GET as getPlan,
  PATCH as patchPlan,
} from '../[id]/route';

const PLAN_ID = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b';
const CAT_A = '11111111-1111-4111-8111-111111111111';
const CAT_B = '22222222-2222-4222-8222-222222222222';
const CAT_C = '33333333-3333-4333-8333-333333333333';

const planRow = (over: Record<string, unknown> = {}) => ({
  id: PLAN_ID,
  name: 'Proyección 2027',
  start_month_key: 24324,
  month_count: 12,
  initial_balance: '0.00',
  view_state: {},
  revision: 0,
  updated_at: new Date('2026-12-08T00:00:00Z'),
  ...over,
});

const categories = [
  { id: CAT_C, name: 'Zapatos' },
  { id: CAT_A, name: 'arriendo' },
  { id: CAT_B, name: 'Mercado' },
];

type Handler = (text: string, values: unknown[]) => unknown;
function routeSql(handler: Handler) {
  mockSql.mockImplementation((strings: TemplateStringsArray, ...values) =>
    Promise.resolve(handler(strings.join('?'), values))
  );
}

const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const jsonReq = (method: string, body?: unknown, url = 'http://t/api') =>
  new Request(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const insertCall = () =>
  mockSql.mock.calls.find((c) =>
    (c[0] as TemplateStringsArray)
      .join('?')
      .includes('INSERT INTO columnar_plans')
  )!;
const arrays = (call: unknown[]) =>
  (call.slice(1) as unknown[]).filter(Array.isArray) as unknown[][];

beforeEach(() => mockSql.mockReset());

describe('POST /api/columnar-plans', () => {
  const baseHandler: Handler = (text) => {
    if (text.includes('FROM categories')) return categories;
    if (text.includes('INSERT INTO columnar_plans')) return [planRow()];
    return [];
  };

  it('crea el plan con Gastos alfabéticos + Ingreso principal + Ahorro', async () => {
    routeSql(baseHandler);
    const res = await createPlan(
      jsonReq('POST', { name: '  Proyección 2027 ', startMonthKey: 24324 })
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.plan.name).toBe('Proyección 2027');
    expect(body.plan.revision).toBe(0);
    expect(body.warnings).toEqual([]);

    const names = arrays(insertCall()).find((a) =>
      a.includes('Ingreso principal')
    )!;
    expect(names).toContain('Ahorro');
    const expenseNames = names.filter(
      (n) => n !== 'Ingreso principal' && n !== 'Ahorro'
    );
    expect(expenseNames).toEqual(['arriendo', 'Mercado', 'Zapatos']);
  });

  it('usa una sola sentencia de inserción (CTEs)', async () => {
    routeSql(baseHandler);
    await createPlan(jsonReq('POST', { name: 'X', startMonthKey: 1 }));
    const inserts = mockSql.mock.calls.filter((c) =>
      (c[0] as TemplateStringsArray).join('?').includes('INSERT INTO')
    );
    expect(inserts).toHaveLength(1);
  });

  it('409 NAME_TAKEN con field name si el nombre ya existe', async () => {
    routeSql((text) => (text.includes('FROM categories') ? categories : []));
    const res = await createPlan(
      jsonReq('POST', { name: 'proyección 2027', startMonthKey: 24324 })
    );
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({
      code: 'NAME_TAKEN',
      field: 'name',
    });
  });

  it('409 NAME_TAKEN también ante una violación de unicidad (23505)', async () => {
    mockSql.mockImplementation((strings: TemplateStringsArray) => {
      const text = strings.join('?');
      if (text.includes('FROM categories')) return Promise.resolve(categories);
      return Promise.reject(Object.assign(new Error('dup'), { code: '23505' }));
    });
    const res = await createPlan(
      jsonReq('POST', { name: 'A', startMonthKey: 1 })
    );
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('NAME_TAKEN');
  });

  it.each([0, 5, 13, 120])('monthCount %s → 400 VALIDATION', async (n) => {
    const res = await createPlan(
      jsonReq('POST', { name: 'A', startMonthKey: 1, monthCount: n })
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({
      code: 'VALIDATION',
      field: 'monthCount',
    });
    expect(mockSql).not.toHaveBeenCalled();
  });

  it('monthCount por defecto es 12', async () => {
    routeSql(baseHandler);
    await createPlan(jsonReq('POST', { name: 'A', startMonthKey: 1 }));
    expect(insertCall().slice(1)).toContain(12);
  });

  it('400 VALIDATION con JSON inválido', async () => {
    const res = await createPlan(
      new Request('http://t/api', { method: 'POST', body: '{no' })
    );
    expect(res.status).toBe(400);
  });
});

describe('POST /api/columnar-plans — copiar estructura (T022)', () => {
  const SUB_ID = '44444444-4444-4444-8444-444444444444';
  const handler =
    (simExists = true): Handler =>
    (text) => {
      if (text.includes('FROM categories')) return categories;
      if (text.includes('FROM simulations'))
        return simExists ? [{ id: 7 }] : [];
      if (text.includes('FROM simulation_subgroups'))
        return [
          {
            id: SUB_ID,
            name: 'Hogar',
            display_order: 0,
            category_id: CAT_A,
          },
        ];
      if (text.includes('INSERT INTO columnar_plans')) return [planRow()];
      return [];
    };

  it('simulación inexistente → 404 SOURCE_NOT_FOUND', async () => {
    routeSql(handler(false));
    const res = await createPlan(
      jsonReq('POST', {
        name: 'A',
        startMonthKey: 1,
        copyStructureFromSimulationId: 99,
      })
    );
    expect(res.status).toBe(404);
    expect((await res.json()).code).toBe('SOURCE_NOT_FOUND');
  });

  it('sin localStructure → orden alfabético y warning LOCAL_STRUCTURE_MISSING', async () => {
    routeSql(handler());
    const res = await createPlan(
      jsonReq('POST', {
        name: 'A',
        startMonthKey: 1,
        copyStructureFromSimulationId: 7,
      })
    );
    expect(res.status).toBe(201);
    expect((await res.json()).warnings).toEqual(['LOCAL_STRUCTURE_MISSING']);
    const arrs = arrays(insertCall());
    expect(arrs.find((a) => a.includes('Hogar'))).toBeDefined();
  });

  it('aplica categoryOrder y excludedCategoryIds', async () => {
    routeSql(handler());
    const res = await createPlan(
      jsonReq('POST', {
        name: 'A',
        startMonthKey: 1,
        copyStructureFromSimulationId: 7,
        localStructure: {
          categoryOrder: [CAT_C, CAT_B, CAT_A],
          excludedCategoryIds: [CAT_B],
        },
      })
    );
    expect((await res.json()).warnings).toEqual([]);
    const names = arrays(insertCall()).find((a) =>
      a.includes('Ingreso principal')
    )!;
    expect(
      names.filter((n) => n !== 'Ingreso principal' && n !== 'Ahorro')
    ).toEqual(['Zapatos', 'arriendo']);
  });

  it('sin copyStructure no hay warning aunque falte localStructure', async () => {
    routeSql(handler());
    const res = await createPlan(
      jsonReq('POST', { name: 'A', startMonthKey: 1 })
    );
    expect((await res.json()).warnings).toEqual([]);
  });
});

describe('GET /api/columnar-plans', () => {
  it('lista los resúmenes', async () => {
    routeSql(() => [planRow()]);
    const res = await listPlans();
    expect(res.status).toBe(200);
    const { plans } = await res.json();
    expect(plans[0]).toEqual({
      id: PLAN_ID,
      name: 'Proyección 2027',
      startMonthKey: 24324,
      monthCount: 12,
      updatedAt: '2026-12-08T00:00:00.000Z',
    });
  });
});

describe('/api/columnar-plans/[id]', () => {
  it('GET con id no UUID → 404 PLAN_NOT_FOUND', async () => {
    const res = await getPlan(jsonReq('GET'), ctx('no-uuid'));
    expect(res.status).toBe(404);
    expect((await res.json()).code).toBe('PLAN_NOT_FOUND');
    expect(mockSql).not.toHaveBeenCalled();
  });

  it('GET de un plan inexistente → 404', async () => {
    routeSql(() => []);
    const res = await getPlan(jsonReq('GET'), ctx(PLAN_ID));
    expect(res.status).toBe(404);
  });

  it('PATCH con baseRevision desfasado → conflict true y aplica el cambio', async () => {
    routeSql(() => [
      planRow({ name: 'Nuevo', revision: 8, previous_revision: 7 }),
    ]);
    const res = await patchPlan(
      jsonReq('PATCH', { baseRevision: 3, name: 'Nuevo' }),
      ctx(PLAN_ID)
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      conflict: true,
      revision: 8,
      plan: { name: 'Nuevo' },
    });
  });

  it('PATCH con baseRevision al día → conflict false', async () => {
    routeSql(() => [planRow({ revision: 8, previous_revision: 7 })]);
    const res = await patchPlan(
      jsonReq('PATCH', { baseRevision: 7, initialBalance: '-250.50' }),
      ctx(PLAN_ID)
    );
    expect((await res.json()).conflict).toBe(false);
  });

  it.each(['999999999999.99', '-999999999999.99'])(
    'PATCH con saldo inicial %p sobre el tope → 400 VALIDATION (T119)',
    async (initialBalance) => {
      const res = await patchPlan(
        jsonReq('PATCH', { baseRevision: 7, initialBalance }),
        ctx(PLAN_ID)
      );
      expect(res.status).toBe(400);
      expect((await res.json()).code).toBe('VALIDATION');
      expect(mockSql).not.toHaveBeenCalled();
    }
  );

  it('POST con saldo inicial sobre el tope → 400 (T119)', async () => {
    const res = await createPlan(
      jsonReq('POST', {
        name: 'X',
        startMonthKey: 1,
        initialBalance: '999999999999.99',
      })
    );
    expect(res.status).toBe(400);
  });

  it('PATCH acepta saldo inicial exactamente en el tope', async () => {
    routeSql(() => [planRow({ revision: 8, previous_revision: 7 })]);
    const res = await patchPlan(
      jsonReq('PATCH', { baseRevision: 7, initialBalance: '-999999999999' }),
      ctx(PLAN_ID)
    );
    expect(res.status).toBe(200);
  });

  it('PATCH solo con viewState no incrementa revision', async () => {
    routeSql(() => [planRow({ revision: 5 })]);
    const res = await patchPlan(
      jsonReq('PATCH', { viewState: { collapsedYears: [2027] } }),
      ctx(PLAN_ID)
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ revision: 5, conflict: false });
    const text = (mockSql.mock.calls[0][0] as TemplateStringsArray).join('?');
    expect(text).not.toMatch(/revision\s*=\s*\S*\s*\+\s*1/);
    expect(text).not.toMatch(/updated_at\s*=/);
  });

  it.each(['split', 'total'])(
    'PATCH de viewState con paymentView %s no incrementa revision',
    async (paymentView) => {
      routeSql(() => [planRow({ revision: 5, view_state: { paymentView } })]);
      const res = await patchPlan(
        jsonReq('PATCH', { viewState: { paymentView } }),
        ctx(PLAN_ID)
      );
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({
        plan: {
          id: PLAN_ID,
          name: 'Proyección 2027',
          startMonthKey: 24324,
          monthCount: 12,
          initialBalance: '0.00',
          viewState: { paymentView },
          revision: 5,
          updatedAt: '2026-12-08T00:00:00.000Z',
        },
        revision: 5,
        conflict: false,
      });
      const call = mockSql.mock.calls[0];
      expect(call.slice(1)).toContain(JSON.stringify({ paymentView }));
      const text = (call[0] as TemplateStringsArray).join('?');
      expect(text).not.toMatch(/revision\s*=\s*\S*\s*\+\s*1/);
    }
  );

  it('PATCH con un paymentView inválido → 400 VALIDATION con el campo', async () => {
    const res = await patchPlan(
      jsonReq('PATCH', { viewState: { paymentView: 'both' } }),
      ctx(PLAN_ID)
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: expect.stringContaining('Invalid'),
      code: 'VALIDATION',
      field: 'viewState.paymentView',
    });
    expect(mockSql).not.toHaveBeenCalled();
  });

  it('GET devuelve paymentType en cada celda', async () => {
    const ROW = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    routeSql((text) => {
      if (text.includes('FROM columnar_plans')) return [planRow()];
      if (text.includes('FROM columnar_plan_cells')) {
        return [
          {
            row_id: ROW,
            month_key: 24324,
            payment_type: 'debit',
            amount: '100.00',
          },
          {
            row_id: ROW,
            month_key: 24324,
            payment_type: 'credit',
            amount: '50.00',
          },
        ];
      }
      return [];
    });
    const res = await getPlan(jsonReq('GET'), ctx(PLAN_ID));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      plan: {
        id: PLAN_ID,
        name: 'Proyección 2027',
        startMonthKey: 24324,
        monthCount: 12,
        initialBalance: '0.00',
        viewState: {},
        revision: 0,
        updatedAt: '2026-12-08T00:00:00.000Z',
      },
      subgroups: [],
      rows: [],
      cells: [
        { rowId: ROW, monthKey: 24324, paymentType: 'debit', amount: '100.00' },
        { rowId: ROW, monthKey: 24324, paymentType: 'credit', amount: '50.00' },
      ],
    });
  });

  it('PATCH de datos sin baseRevision → 400', async () => {
    const res = await patchPlan(jsonReq('PATCH', { name: 'X' }), ctx(PLAN_ID));
    expect(res.status).toBe(400);
    expect((await res.json()).field).toBe('baseRevision');
  });

  it('PATCH renombrar a un nombre existente → 409 NAME_TAKEN', async () => {
    mockSql.mockRejectedValue(
      Object.assign(new Error('dup'), { code: '23505' })
    );
    const res = await patchPlan(
      jsonReq('PATCH', { baseRevision: 0, name: 'Otro' }),
      ctx(PLAN_ID)
    );
    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({
      code: 'NAME_TAKEN',
      field: 'name',
    });
  });

  it('PATCH de un plan inexistente → 404', async () => {
    routeSql(() => []);
    const res = await patchPlan(
      jsonReq('PATCH', { baseRevision: 0, name: 'X' }),
      ctx(PLAN_ID)
    );
    expect(res.status).toBe(404);
  });

  it('DELETE → { success: true }; 404 si no existe', async () => {
    routeSql(() => [{ id: PLAN_ID }]);
    const ok = await deletePlan(jsonReq('DELETE'), ctx(PLAN_ID));
    expect(await ok.json()).toEqual({ success: true });
    routeSql(() => []);
    const missing = await deletePlan(jsonReq('DELETE'), ctx(PLAN_ID));
    expect(missing.status).toBe(404);
  });
});
