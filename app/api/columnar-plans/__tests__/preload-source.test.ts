/**
 * @jest-environment node
 */
const mockSql = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

import { GET } from '../[id]/preload-source/route';

const PLAN_ID = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b';
const PERIOD_ID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const CAT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const CAT2 = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const ctx = { params: Promise.resolve({ id: PLAN_ID }) };
const req = (qs: string) =>
  new Request(
    `http://localhost/api/columnar-plans/${PLAN_ID}/preload-source?${qs}`
  );

/** Responde según la tabla consultada. */
function setup(data: {
  source?: unknown[];
  categories?: unknown[];
  incomes?: unknown[];
}) {
  const seen: string[] = [];
  mockSql.mockImplementation((strings: TemplateStringsArray) => {
    const text = strings.join('?');
    seen.push(text);
    if (/FROM simulations\b|FROM periods\b/.test(text) && !/JOIN/.test(text)) {
      return Promise.resolve(data.source ?? []);
    }
    if (/simulation_incomes|FROM incomes/.test(text)) {
      return Promise.resolve(data.incomes ?? []);
    }
    return Promise.resolve(data.categories ?? []);
  });
  return seen;
}

beforeEach(() => mockSql.mockReset());

describe('GET preload-source — simulación', () => {
  it('efectivo + crédito − ahorros, con recorte a 0 y warning', async () => {
    const seen = setup({
      source: [{ id: 7, name: 'Sim enero' }],
      categories: [
        { category_id: CAT, name: 'Arriendo', amount: '1500000.00' },
        { category_id: CAT2, name: 'Mercado', amount: '-250.50' },
      ],
      incomes: [{ name: 'Salario', amount: '10000000.00' }],
    });
    const res = await GET(req('type=simulation&sourceId=7'), ctx);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      source: { type: 'simulation', id: '7', name: 'Sim enero' },
      categories: [
        { categoryId: CAT, categoryName: 'Arriendo', amount: '1500000' },
        { categoryId: CAT2, categoryName: 'Mercado', amount: '0' },
      ],
      incomes: [{ name: 'Salario', amount: '10000000' }],
      warnings: [`NEGATIVE_CLAMPED:${CAT2}`],
    });
    const sql = seen.join('\n');
    expect(sql).toMatch(/ahorro_efectivo_amount/);
    expect(sql).toMatch(/ahorro_credito_amount/);
    expect(sql).toMatch(/simulation_incomes/);
  });

  it('simulación inexistente → 404 SOURCE_NOT_FOUND', async () => {
    setup({ source: [] });
    const res = await GET(req('type=simulation&sourceId=99'), ctx);
    expect(res.status).toBe(404);
    expect((await res.json()).code).toBe('SOURCE_NOT_FOUND');
  });

  it('sourceId no numérico → 404 SOURCE_NOT_FOUND', async () => {
    setup({});
    const res = await GET(req('type=simulation&sourceId=abc'), ctx);
    expect(res.status).toBe(404);
    expect((await res.json()).code).toBe('SOURCE_NOT_FOUND');
  });
});

describe('GET preload-source — periodo', () => {
  it('suma budgets de todos los métodos de pago e ingresos por descripción', async () => {
    const seen = setup({
      source: [{ id: PERIOD_ID, name: 'Enero 2027' }],
      categories: [
        { category_id: CAT, name: 'Arriendo', amount: '1800000.00' },
      ],
      incomes: [{ name: 'Salario', amount: '9000000.00' }],
    });
    const res = await GET(req(`type=period&sourceId=${PERIOD_ID}`), ctx);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.source).toEqual({
      type: 'period',
      id: PERIOD_ID,
      name: 'Enero 2027',
    });
    expect(body.categories[0].amount).toBe('1800000');
    expect(body.incomes).toEqual([{ name: 'Salario', amount: '9000000' }]);
    expect(body.warnings).toEqual([]);
    const sql = seen.join('\n');
    expect(sql).toMatch(/SUM\(b\.expected_amount\)/);
    expect(sql).not.toMatch(/payment_method\s*=/);
    expect(sql).toMatch(/GROUP BY[\s\S]*description/);
  });

  it('periodo inexistente o id inválido → 404 SOURCE_NOT_FOUND', async () => {
    setup({ source: [] });
    let res = await GET(req(`type=period&sourceId=${PERIOD_ID}`), ctx);
    expect(res.status).toBe(404);
    expect((await res.json()).code).toBe('SOURCE_NOT_FOUND');
    res = await GET(req('type=period&sourceId=not-a-uuid'), ctx);
    expect(res.status).toBe(404);
    expect((await res.json()).code).toBe('SOURCE_NOT_FOUND');
  });
});

describe('GET preload-source — validación', () => {
  it('type inválido → 400 VALIDATION', async () => {
    setup({});
    const res = await GET(req('type=otro&sourceId=1'), ctx);
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('VALIDATION');
  });
});
