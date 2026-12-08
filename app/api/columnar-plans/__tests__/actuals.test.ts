/**
 * @jest-environment node
 */
const mockSql = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

import { GET } from '../[id]/actuals/route';

const PLAN_ID = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b';
const P1 = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const P2 = '1a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6e';
const CAT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const ctx = { params: Promise.resolve({ id: PLAN_ID }) };
const req = () =>
  new Request(`http://localhost/api/columnar-plans/${PLAN_ID}/actuals`);

// 2026-01 → monthKey 2026*12 + 0 (periods.month ya es 0–11, sin ±1)
const JAN_2026 = 2026 * 12;

function setup(data: {
  plan?: unknown[];
  periods?: unknown[];
  budgets?: unknown[];
  expenses?: unknown[];
  incomes?: unknown[];
}) {
  const seen: { text: string; values: unknown[] }[] = [];
  mockSql.mockImplementation(
    (strings: TemplateStringsArray, ...values: unknown[]) => {
      const text = strings.join('?');
      seen.push({ text, values });
      if (/FROM columnar_plans/.test(text)) {
        return Promise.resolve(
          data.plan ?? [{ start_month_key: JAN_2026, month_count: 12 }]
        );
      }
      if (/FROM periods/.test(text)) return Promise.resolve(data.periods ?? []);
      if (/FROM budgets/.test(text)) return Promise.resolve(data.budgets ?? []);
      if (/FROM expenses/.test(text))
        return Promise.resolve(data.expenses ?? []);
      if (/FROM incomes/.test(text)) return Promise.resolve(data.incomes ?? []);
      return Promise.resolve([]);
    }
  );
  return seen;
}

beforeEach(() => mockSql.mockReset());

describe('GET actuals', () => {
  it('cruza por year*12 + month sin ±1 y arma la respuesta', async () => {
    const seen = setup({
      periods: [{ id: P1, month_key: String(JAN_2026) }],
      budgets: [{ period_id: P1, category_id: CAT, budget: '1500000.00' }],
      expenses: [{ period_id: P1, category_id: CAT, spent: '1480000.00' }],
      incomes: [{ period_id: P1, income_total: '9800000.00' }],
    });
    const res = await GET(req(), ctx);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      months: [
        {
          monthKey: JAN_2026,
          periodId: P1,
          incomeTotal: '9800000',
          categories: [
            { categoryId: CAT, budget: '1500000', spent: '1480000' },
          ],
        },
      ],
      warnings: [],
    });
    const periodsQuery = seen.find((s) => /FROM periods/.test(s.text))!;
    expect(periodsQuery.text).toMatch(/year\s*\*\s*12\s*\+\s*(p\.)?month/);
    expect(periodsQuery.text).not.toMatch(/month\s*[-+]\s*1/);
    expect(periodsQuery.values).toEqual(
      expect.arrayContaining([JAN_2026, JAN_2026 + 11])
    );
  });

  it('spent excluye pendientes y transferencias y suma todos los métodos', async () => {
    const seen = setup({
      periods: [{ id: P1, month_key: String(JAN_2026) }],
    });
    await GET(req(), ctx);
    const exp = seen.find((s) => /FROM expenses/.test(s.text))!;
    expect(exp.text).toMatch(/pending IS NULL OR e\.pending = false/);
    expect(exp.text).toMatch(/destination_fund_id IS NULL/);
    expect(exp.text).not.toMatch(/payment_method\s*=/);
    const bud = seen.find((s) => /FROM budgets/.test(s.text))!;
    expect(bud.text).not.toMatch(/payment_method\s*=/);
  });

  it('una transferencia hace que spent difiera del dashboard en ese monto', async () => {
    // El filtro vive en SQL; aquí se verifica que el WHERE lo incluye y que
    // el valor devuelto (ya sin la transferencia) se propaga tal cual.
    const seen = setup({
      periods: [{ id: P1, month_key: String(JAN_2026) }],
      budgets: [{ period_id: P1, category_id: CAT, budget: '500' }],
      expenses: [{ period_id: P1, category_id: CAT, spent: '300' }], // 400 dashboard − 100 transferencia
    });
    const body = await (await GET(req(), ctx)).json();
    expect(body.months[0].categories[0].spent).toBe('300');
    expect(seen.find((s) => /FROM expenses/.test(s.text))!.text).toMatch(
      /e\.destination_fund_id IS NULL/
    );
  });

  it('meses sin periodo se omiten', async () => {
    setup({ periods: [] });
    const body = await (await GET(req(), ctx)).json();
    expect(body).toEqual({ months: [], warnings: [] });
  });

  it('periodos duplicados en el mismo mes se suman con warning', async () => {
    setup({
      periods: [
        { id: P1, month_key: String(JAN_2026) },
        { id: P2, month_key: String(JAN_2026) },
      ],
      budgets: [
        { period_id: P1, category_id: CAT, budget: '100' },
        { period_id: P2, category_id: CAT, budget: '50.50' },
      ],
      expenses: [
        { period_id: P1, category_id: CAT, spent: '10' },
        { period_id: P2, category_id: CAT, spent: '5' },
      ],
      incomes: [
        { period_id: P1, income_total: '1000' },
        { period_id: P2, income_total: '200' },
      ],
    });
    const body = await (await GET(req(), ctx)).json();
    expect(body.warnings).toEqual([`DUPLICATE_PERIOD:${JAN_2026}`]);
    expect(body.months).toHaveLength(1);
    expect(body.months[0].incomeTotal).toBe('1200');
    expect(body.months[0].categories).toEqual([
      { categoryId: CAT, budget: '150.50', spent: '15' },
    ]);
  });

  it('plan inexistente → 404 PLAN_NOT_FOUND', async () => {
    setup({ plan: [] });
    const res = await GET(req(), ctx);
    expect(res.status).toBe(404);
    expect((await res.json()).code).toBe('PLAN_NOT_FOUND');
  });
});
