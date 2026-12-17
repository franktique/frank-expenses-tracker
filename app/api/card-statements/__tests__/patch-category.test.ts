/**
 * @jest-environment node
 */
const mockSql = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

import { NextRequest } from 'next/server';
import { line, statement } from '@/lib/card-statements/__tests__/factory';
import type { PeriodRow } from '@/lib/period-resolver';
import { GET } from '../route';
import { PATCH } from '../[id]/route';

const STATEMENT_ID = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b';
const CATEGORY_ID = '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a';
const PERIOD = {
  id: '11111111-2222-4333-8444-555555555555',
  name: 'Diciembre 2026',
  month: 11,
  year: 2026,
  is_open: true,
} as PeriodRow;

const { id: _id, ...data } = statement([line()], {
  minimumPayment: 50_000,
  totalPayment: 50_000,
});

const text = (strings: unknown) =>
  (strings as string[]).join('?').replace(/\s+/g, ' ');
const calls = () =>
  mockSql.mock.calls.map(([strings, ...values]) => ({
    text: text(strings),
    values,
  }));

const patch = (id: string, body: unknown) =>
  PATCH(
    new NextRequest(`http://t/api/card-statements/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) }
  );

beforeEach(() => {
  mockSql.mockReset();
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('PATCH /api/card-statements/[id] (payment category)', () => {
  it('updates payment_category_id and the month reconciliation reflects it', async () => {
    let stored: string | null = null;
    mockSql.mockImplementation((strings: string[], ...values: unknown[]) => {
      const sqlText = text(strings);
      if (sqlText.includes('UPDATE card_statements')) {
        // creditCardId unchanged flag, its value, categoryChanged flag, value.
        stored = values[3] as string | null;
        return Promise.resolve([{ id: STATEMENT_ID }]);
      }
      if (sqlText.includes('FROM periods')) return Promise.resolve([PERIOD]);
      if (sqlText.includes('FROM credit_cards')) return Promise.resolve([]);
      if (sqlText.includes('COUNT(*)::int'))
        return Promise.resolve([
          { payment_month: 11, payment_year: 2026, count: 1 },
        ]);
      if (sqlText.includes('card_statement_fixes')) return Promise.resolve([]);
      if (sqlText.includes('FROM card_statement_decisions'))
        return Promise.resolve([]);
      if (sqlText.includes('SELECT data FROM card_statements'))
        return Promise.resolve([]);
      if (sqlText.includes('FROM card_statements'))
        return Promise.resolve([
          {
            id: STATEMENT_ID,
            credit_card_id: null,
            payment_category_id: stored,
            payment_month: 11,
            payment_year: 2026,
            data,
          },
        ]);
      if (sqlText.includes('AS start'))
        return Promise.resolve([{ start: '2026-01-01' }]);
      if (sqlText.includes('FROM budgets'))
        return Promise.resolve([{ total: '300000' }]);
      if (sqlText.includes('SUM(amount)'))
        return Promise.resolve([{ total: '120000' }]);
      if (sqlText.includes('FROM expenses e')) return Promise.resolve([]);
      throw new Error(`Consulta sin respuesta: ${sqlText}`);
    });

    const res = await patch(STATEMENT_ID, { paymentCategoryId: CATEGORY_ID });

    expect([res.status, await res.json()]).toEqual([200, { ok: true }]);
    const update = calls().find((c) =>
      c.text.includes('UPDATE card_statements')
    );
    expect(update?.values).toEqual([
      false,
      null,
      true,
      CATEGORY_ID,
      STATEMENT_ID,
    ]);

    const month = await GET(
      new NextRequest('http://t/api/card-statements?month=11&year=2026')
    );
    const body = await month.json();
    expect(body.statements.map((e: any) => e.paymentCategoryId)).toEqual([
      CATEGORY_ID,
    ]);
    expect(body.budgets).toEqual({
      [CATEGORY_ID]: { expected: 300_000, paid: 120_000 },
    });
    const budgetQuery = calls().find((c) => c.text.includes('FROM budgets'));
    expect(budgetQuery?.values).toEqual([PERIOD.id, CATEGORY_ID]);
  });

  it('rejects an id that is not a UUID', async () => {
    const res = await patch('not-a-uuid', { paymentCategoryId: CATEGORY_ID });

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Datos inválidos' });
    expect(mockSql).not.toHaveBeenCalled();
  });

  it('rejects a category that is not a UUID', async () => {
    const res = await patch(STATEMENT_ID, { paymentCategoryId: 'nope' });

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: 'Datos inválidos' });
    expect(mockSql).not.toHaveBeenCalled();
  });

  it('answers 404 for an unknown statement', async () => {
    mockSql.mockResolvedValue([]);

    const res = await patch(STATEMENT_ID, { paymentCategoryId: CATEGORY_ID });

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'Extracto no encontrado' });
  });
});
