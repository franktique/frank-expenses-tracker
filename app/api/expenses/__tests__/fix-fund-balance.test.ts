/**
 * @jest-environment node
 */
const mockSql = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

import { NextRequest } from 'next/server';
import { POST } from '../route';
import { DELETE, PUT } from '../[id]/route';

const EXPENSE_ID = '4c1d7a52-0b1e-4f0a-8a55-5c1f3e6f9a10';
const CATEGORY_ID = '11111111-1111-4111-8111-111111111111';
const PERIOD_ID = '22222222-2222-4222-8222-222222222222';
const CARD_ID = '33333333-3333-4333-8333-333333333333';
const FUND_ID = '44444444-4444-4444-8444-444444444444';

const text = (strings: unknown) =>
  (strings as string[]).join('?').replace(/\s+/g, ' ').trim();

/** Every `UPDATE funds` the request issued, in order. */
const fundUpdates = () =>
  mockSql.mock.calls
    .map(([strings, ...values]) => ({ sql: text(strings), values }))
    .filter((c) => c.sql.startsWith('UPDATE funds'))
    .map((c) => ({
      sql: c.sql,
      amount: c.values[0],
      fundId: c.values[1],
    }));

const ADD =
  'UPDATE funds SET current_balance = current_balance + ? WHERE id = ?';
const SUBTRACT =
  'UPDATE funds SET current_balance = current_balance - ? WHERE id = ?';

/** The expense row as stored: credit or cash, with or without source fund. */
const stored = (x: Record<string, unknown> = {}) => ({
  id: EXPENSE_ID,
  category_id: CATEGORY_ID,
  period_id: PERIOD_ID,
  date: '2026-11-10',
  event: null,
  event_id: null,
  payment_method: 'cash',
  description: 'Panadería Aurora',
  amount: 50_000,
  source_fund_id: FUND_ID,
  destination_fund_id: null,
  credit_card_id: null,
  pending: false,
  is_verified: true,
  store_name: null,
  ...x,
});

function database(row: Record<string, unknown>) {
  mockSql.mockImplementation((strings: unknown) => {
    const sqlText = text(strings);
    if (sqlText.startsWith('SELECT e.* FROM expenses e'))
      return Promise.resolve([row]);
    if (sqlText.startsWith('UPDATE expenses'))
      return Promise.resolve([{ ...row }]);
    if (sqlText.startsWith('INSERT INTO expenses'))
      return Promise.resolve([{ id: EXPENSE_ID }]);
    if (sqlText.startsWith('DELETE FROM expenses'))
      return Promise.resolve([{ ...row }]);
    if (sqlText.startsWith('SELECT e.*, c.name'))
      return Promise.resolve([{ ...row }]);
    return Promise.resolve([]);
  });
}

const put = (body: unknown) =>
  PUT(
    new NextRequest(`http://t/api/expenses/${EXPENSE_ID}`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id: EXPENSE_ID }) }
  );

beforeEach(() => {
  mockSql.mockReset();
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('fund balances when a statement fix edits an expense', () => {
  it('moves a cash expense to the card: reverts and reapplies the same amount', async () => {
    database(stored());

    const res = await put({
      payment_method: 'credit',
      credit_card_id: CARD_ID,
      date: '2026-11-10',
    });

    expect(res.status).toBe(200);
    expect(fundUpdates()).toEqual([
      { sql: ADD, amount: 50_000, fundId: FUND_ID },
      { sql: SUBTRACT, amount: 50_000, fundId: FUND_ID },
    ]);
  });

  it('moves an expense from another card: reverts and reapplies the same amount', async () => {
    database(stored({ payment_method: 'credit', credit_card_id: 'otra' }));

    const res = await put({
      credit_card_id: CARD_ID,
      payment_method: 'credit',
      date: '2026-11-10',
    });

    expect(res.status).toBe(200);
    expect(fundUpdates()).toEqual([
      { sql: ADD, amount: 50_000, fundId: FUND_ID },
      { sql: SUBTRACT, amount: 50_000, fundId: FUND_ID },
    ]);
  });

  it('corrects the amount: gives back the old one and takes the new one', async () => {
    database(stored({ payment_method: 'credit', credit_card_id: CARD_ID }));

    const res = await put({ amount: 65_000, date: '2026-11-10' });

    expect(res.status).toBe(200);
    expect(fundUpdates()).toEqual([
      { sql: ADD, amount: 50_000, fundId: FUND_ID },
      { sql: SUBTRACT, amount: 65_000, fundId: FUND_ID },
    ]);
  });

  it('undoes a card move with the before values: same statements as the move', async () => {
    database(stored({ payment_method: 'credit', credit_card_id: CARD_ID }));

    const res = await put({
      credit_card_id: null,
      payment_method: 'cash',
      date: '2026-11-10',
    });

    expect(res.status).toBe(200);
    expect(fundUpdates()).toEqual([
      { sql: ADD, amount: 50_000, fundId: FUND_ID },
      { sql: SUBTRACT, amount: 50_000, fundId: FUND_ID },
    ]);
  });

  it('undoes an amount correction: gives back the corrected amount and takes the original', async () => {
    database(
      stored({
        payment_method: 'credit',
        credit_card_id: CARD_ID,
        amount: 65_000,
      })
    );

    const res = await put({ amount: 50_000, date: '2026-11-10' });

    expect(res.status).toBe(200);
    expect(fundUpdates()).toEqual([
      { sql: ADD, amount: 65_000, fundId: FUND_ID },
      { sql: SUBTRACT, amount: 50_000, fundId: FUND_ID },
    ]);
  });

  it('edits an expense with no source fund: nothing is given back and the new take targets no fund', async () => {
    database(stored({ source_fund_id: null }));

    const res = await put({
      payment_method: 'credit',
      credit_card_id: CARD_ID,
      date: '2026-11-10',
    });

    expect(res.status).toBe(200);
    expect(fundUpdates()).toEqual([
      { sql: SUBTRACT, amount: 50_000, fundId: null },
    ]);
  });
});

describe('fund balances when a statement fix registers or removes an expense', () => {
  const register = () =>
    POST(
      new NextRequest('http://t/api/expenses', {
        method: 'POST',
        body: JSON.stringify({
          category_id: CATEGORY_ID,
          period_id: PERIOD_ID,
          date: '2026-11-10',
          payment_method: 'credit',
          description: 'Panadería Aurora',
          amount: 50_000,
          credit_card_id: CARD_ID,
        }),
      })
    );

  it('registers an expense without source fund: no fund is updated', async () => {
    database(stored({ source_fund_id: null }));

    const res = await register();

    expect(res.status).toBe(201);
    expect(fundUpdates()).toEqual([]);
  });

  it('undoes the registration of an expense without source fund: no fund is updated', async () => {
    database(stored({ source_fund_id: null }));

    const res = await DELETE(
      new NextRequest(`http://t/api/expenses/${EXPENSE_ID}`, {
        method: 'DELETE',
      }),
      { params: Promise.resolve({ id: EXPENSE_ID }) }
    );

    expect(res.status).toBe(200);
    expect(fundUpdates()).toEqual([]);
  });
});
