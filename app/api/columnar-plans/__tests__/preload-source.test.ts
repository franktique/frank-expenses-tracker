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

interface Data {
  source?: unknown[];
  simulationBudgets?: unknown[];
  simulationIncomes?: unknown[];
  budgets?: unknown[];
  expenses?: unknown[];
  incomes?: unknown[];
  categories?: unknown[];
}

/** Responde según la tabla consultada y devuelve el SQL visto. */
function setup(data: Data) {
  const seen: string[] = [];
  mockSql.mockImplementation((strings: TemplateStringsArray) => {
    const text = strings.join('?');
    seen.push(text);
    if (/FROM simulations\b|FROM periods\b/.test(text)) {
      return Promise.resolve(data.source ?? []);
    }
    if (/FROM simulation_budgets/.test(text)) {
      return Promise.resolve(data.simulationBudgets ?? []);
    }
    if (/FROM simulation_incomes/.test(text)) {
      return Promise.resolve(data.simulationIncomes ?? []);
    }
    if (/FROM budgets/.test(text)) return Promise.resolve(data.budgets ?? []);
    if (/FROM expenses/.test(text)) return Promise.resolve(data.expenses ?? []);
    if (/FROM incomes/.test(text)) return Promise.resolve(data.incomes ?? []);
    if (/FROM categories/.test(text)) {
      return Promise.resolve(data.categories ?? []);
    }
    return Promise.resolve([]);
  });
  return seen;
}

const bucket = (
  category: string,
  paymentBucket: 'debit' | 'credit',
  amount: string
) => ({
  period_id: PERIOD_ID,
  category_id: category,
  bucket: paymentBucket,
  amount,
});

const CATEGORY_NAMES = [
  { id: CAT, name: 'Mercado' },
  { id: CAT2, name: 'Arriendo' },
];

beforeEach(() => mockSql.mockReset());

describe('GET preload-source — simulación', () => {
  it('débito = efectivo − ahorro, crédito = crédito − ahorro; recorta negativos a 0', async () => {
    const seen = setup({
      source: [{ id: 7, name: 'Sim enero' }],
      simulationBudgets: [
        {
          category_id: CAT2,
          name: 'Arriendo',
          debit: '1500000.00',
          credit: '0',
        },
        {
          category_id: CAT,
          name: 'Mercado',
          debit: '-250.50',
          credit: '90000.50',
        },
      ],
      simulationIncomes: [{ name: 'Salario', amount: '10000000.00' }],
    });
    const res = await GET(req('type=simulation&sourceId=7'), ctx);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      source: { type: 'simulation', id: '7', name: 'Sim enero' },
      categories: [
        {
          categoryId: CAT2,
          categoryName: 'Arriendo',
          debit: '1500000',
          credit: '0',
        },
        {
          categoryId: CAT,
          categoryName: 'Mercado',
          debit: '0',
          credit: '90000.50',
        },
      ],
      incomes: [{ name: 'Salario', amount: '10000000' }],
      warnings: [`NEGATIVE_CLAMPED:${CAT}:debit`],
    });
    const sql = seen.join('\n');
    expect(sql).toMatch(/efectivo_amount[\s\S]*ahorro_efectivo_amount/);
    expect(sql).toMatch(/credito_amount[\s\S]*ahorro_credito_amount/);
  });

  it('simulación inexistente → 404 SOURCE_NOT_FOUND', async () => {
    setup({ source: [] });
    const res = await GET(req('type=simulation&sourceId=99'), ctx);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      error: 'Fuente de precarga no encontrada',
      code: 'SOURCE_NOT_FOUND',
    });
  });

  it('sourceId no numérico → 404 SOURCE_NOT_FOUND', async () => {
    setup({});
    const res = await GET(req('type=simulation&sourceId=abc'), ctx);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      error: 'Fuente de precarga no encontrada',
      code: 'SOURCE_NOT_FOUND',
    });
  });
});

describe('GET preload-source — presupuesto de un periodo', () => {
  it('separa débito y crédito del presupuesto y ordena por nombre', async () => {
    const seen = setup({
      source: [{ id: PERIOD_ID, name: 'Enero 2027' }],
      budgets: [
        bucket(CAT, 'debit', '300000.00'),
        bucket(CAT, 'credit', '100000.00'),
        bucket(CAT2, 'debit', '1800000.00'),
      ],
      categories: CATEGORY_NAMES,
      incomes: [{ name: 'Salario', amount: '9000000.00' }],
    });
    const res = await GET(req(`type=period&sourceId=${PERIOD_ID}`), ctx);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      source: { type: 'period', id: PERIOD_ID, name: 'Enero 2027' },
      categories: [
        {
          categoryId: CAT2,
          categoryName: 'Arriendo',
          debit: '1800000',
          credit: '0',
        },
        {
          categoryId: CAT,
          categoryName: 'Mercado',
          debit: '300000',
          credit: '100000',
        },
      ],
      incomes: [{ name: 'Salario', amount: '9000000' }],
      warnings: [],
    });
    const sql = seen.join('\n');
    expect(sql).toMatch(/FROM budgets/);
    expect(sql).not.toMatch(/FROM expenses/);
  });

  it('periodo inexistente → 404 SOURCE_NOT_FOUND', async () => {
    setup({ source: [] });
    const res = await GET(req(`type=period&sourceId=${PERIOD_ID}`), ctx);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      error: 'Fuente de precarga no encontrada',
      code: 'SOURCE_NOT_FOUND',
    });
  });

  it('id con formato inválido → 404 SOURCE_NOT_FOUND', async () => {
    setup({});
    const res = await GET(req('type=period&sourceId=not-a-uuid'), ctx);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      error: 'Fuente de precarga no encontrada',
      code: 'SOURCE_NOT_FOUND',
    });
  });
});

describe('GET preload-source — gastos reales de un periodo', () => {
  it('30 000 efectivo + 20 000 débito + 40 000 crédito (sin pendientes ni transferencias) → débito 50 000, crédito 40 000', async () => {
    const seen = setup({
      source: [{ id: PERIOD_ID, name: 'Enero 2027' }],
      // La BD ya agrupó: efectivo y débito suman en el bucket debit; el
      // pendiente de 10 000 y la transferencia de 5 000 quedan fuera por el WHERE.
      expenses: [
        bucket(CAT, 'debit', '50000.00'),
        bucket(CAT, 'credit', '40000.00'),
      ],
      categories: [CATEGORY_NAMES[0]],
      incomes: [{ name: 'Salario', amount: '8000000.00' }],
    });
    const res = await GET(
      req(`type=period_actuals&sourceId=${PERIOD_ID}`),
      ctx
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      source: { type: 'period_actuals', id: PERIOD_ID, name: 'Enero 2027' },
      categories: [
        {
          categoryId: CAT,
          categoryName: 'Mercado',
          debit: '50000',
          credit: '40000',
        },
      ],
      incomes: [{ name: 'Salario', amount: '8000000' }],
      warnings: [],
    });
    const sql = seen.join('\n');
    expect(sql).toMatch(/FROM expenses/);
    expect(sql).toMatch(/pending/);
    expect(sql).toMatch(/destination_fund_id IS NULL/);
    expect(sql).not.toMatch(/FROM budgets/);
  });

  it('una categoría con un solo bucket lleva "0" en el otro', async () => {
    setup({
      source: [{ id: PERIOD_ID, name: 'Enero 2027' }],
      expenses: [bucket(CAT, 'credit', '12.50')],
      categories: [CATEGORY_NAMES[0]],
    });
    const res = await GET(
      req(`type=period_actuals&sourceId=${PERIOD_ID}`),
      ctx
    );
    expect(await res.json()).toEqual({
      source: { type: 'period_actuals', id: PERIOD_ID, name: 'Enero 2027' },
      categories: [
        {
          categoryId: CAT,
          categoryName: 'Mercado',
          debit: '0',
          credit: '12.50',
        },
      ],
      incomes: [],
      warnings: [],
    });
  });

  it('un periodo sin gastos devuelve categorías vacías', async () => {
    setup({ source: [{ id: PERIOD_ID, name: 'Enero 2027' }] });
    const res = await GET(
      req(`type=period_actuals&sourceId=${PERIOD_ID}`),
      ctx
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      source: { type: 'period_actuals', id: PERIOD_ID, name: 'Enero 2027' },
      categories: [],
      incomes: [],
      warnings: [],
    });
  });
});

describe('GET preload-source — errores', () => {
  it('type desconocido → 400 VALIDATION con field type', async () => {
    setup({});
    const res = await GET(req('type=otro&sourceId=1'), ctx);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: expect.any(String),
      code: 'VALIDATION',
      field: 'type',
    });
  });

  it('sourceId vacío → 400 VALIDATION con field sourceId', async () => {
    setup({});
    const res = await GET(req('type=period&sourceId='), ctx);
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: expect.any(String),
      code: 'VALIDATION',
      field: 'sourceId',
    });
  });

  it('id de plan inválido → 404 PLAN_NOT_FOUND', async () => {
    setup({});
    const res = await GET(req('type=period&sourceId=1'), {
      params: Promise.resolve({ id: 'no-es-uuid' }),
    });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      error: 'Plan no encontrado',
      code: 'PLAN_NOT_FOUND',
    });
  });

  it('fallo de la BD → 500 INTERNAL', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    mockSql.mockRejectedValue(new Error('boom'));
    const res = await GET(req(`type=period&sourceId=${PERIOD_ID}`), ctx);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: 'Error interno del servidor',
      code: 'INTERNAL',
    });
  });
});
