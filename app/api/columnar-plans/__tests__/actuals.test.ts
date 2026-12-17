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

const row = (
  period: string,
  bucket: 'debit' | 'credit',
  amount: string,
  category = CAT
) => ({ period_id: period, category_id: category, bucket, amount });

beforeEach(() => mockSql.mockReset());

describe('GET actuals', () => {
  it('cruza por year*12 + month sin ±1 y devuelve débito y crédito por separado', async () => {
    const seen = setup({
      periods: [{ id: P1, month_key: String(JAN_2026) }],
      budgets: [row(P1, 'debit', '300000.00'), row(P1, 'credit', '100000.00')],
      expenses: [row(P1, 'debit', '50000.00'), row(P1, 'credit', '40000.00')],
      incomes: [{ period_id: P1, amount: '9800000.00' }],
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
            {
              categoryId: CAT,
              budgetDebit: '300000',
              budgetCredit: '100000',
              spentDebit: '50000',
              spentCredit: '40000',
            },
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

  it('el SQL de gasto sale del helper: sin pendientes ni transferencias y con el CASE', async () => {
    const seen = setup({
      periods: [{ id: P1, month_key: String(JAN_2026) }],
    });
    await GET(req(), ctx);
    const exp = seen.find((s) => /FROM expenses/.test(s.text))!;
    expect(exp.text).toMatch(/pending IS NULL OR e\.pending = false/);
    expect(exp.text).toMatch(/destination_fund_id IS NULL/);
    expect(exp.text).toMatch(/CASE WHEN e\.payment_method = 'credit'/);
    expect(exp.values).toEqual([[P1]]);
  });

  it('una categoría solo con gasto en crédito deja los demás montos en 0', async () => {
    setup({
      periods: [{ id: P1, month_key: String(JAN_2026) }],
      expenses: [row(P1, 'credit', '300')],
    });
    const body = await (await GET(req(), ctx)).json();
    expect(body).toEqual({
      months: [
        {
          monthKey: JAN_2026,
          periodId: P1,
          incomeTotal: '0',
          categories: [
            {
              categoryId: CAT,
              budgetDebit: '0',
              budgetCredit: '0',
              spentDebit: '0',
              spentCredit: '300',
            },
          ],
        },
      ],
      warnings: [],
    });
  });

  it('meses sin periodo se omiten', async () => {
    setup({ periods: [] });
    const res = await GET(req(), ctx);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ months: [], warnings: [] });
  });

  it('periodos duplicados en el mismo mes se suman con warning', async () => {
    setup({
      periods: [
        { id: P1, month_key: String(JAN_2026) },
        { id: P2, month_key: String(JAN_2026) },
      ],
      budgets: [row(P1, 'debit', '100'), row(P2, 'debit', '50.50')],
      expenses: [row(P1, 'credit', '10'), row(P2, 'credit', '5')],
      incomes: [
        { period_id: P1, amount: '1000' },
        { period_id: P2, amount: '200' },
      ],
    });
    expect(await (await GET(req(), ctx)).json()).toEqual({
      months: [
        {
          monthKey: JAN_2026,
          periodId: P1,
          incomeTotal: '1200',
          categories: [
            {
              categoryId: CAT,
              budgetDebit: '150.50',
              budgetCredit: '0',
              spentDebit: '0',
              spentCredit: '15',
            },
          ],
        },
      ],
      warnings: [`DUPLICATE_PERIOD:${JAN_2026}`],
    });
  });

  it('plan inexistente → 404 PLAN_NOT_FOUND', async () => {
    setup({ plan: [] });
    const res = await GET(req(), ctx);
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      error: 'Plan no encontrado',
      code: 'PLAN_NOT_FOUND',
    });
  });

  it('error de base de datos → 500 INTERNAL', async () => {
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    mockSql.mockRejectedValue(new Error('boom'));
    const res = await GET(req(), ctx);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: 'Error interno del servidor',
      code: 'INTERNAL',
    });
    spy.mockRestore();
  });
});
