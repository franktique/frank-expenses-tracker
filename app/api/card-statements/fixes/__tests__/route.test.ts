/**
 * @jest-environment node
 */
const mockSql = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

import { NextRequest } from 'next/server';
import { DELETE, POST } from '../route';

const STATEMENT_ID = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b';
const EXPENSE_ID = '9d8c7b6a-5f4e-4d3c-8b2a-1f0e9d8c7b6a';

const calls = () =>
  mockSql.mock.calls.map(([strings, ...values]) => ({
    text: (strings as string[]).join('?').replace(/\s+/g, ' ').trim(),
    values,
  }));

const send = (method: 'POST' | 'DELETE', body: unknown) => {
  const request = new NextRequest('http://t/api/card-statements/fixes', {
    method,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
  return method === 'POST' ? POST(request) : DELETE(request);
};

beforeEach(() => {
  mockSql.mockReset();
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('POST /api/card-statements/fixes', () => {
  it('upserts the fix of a line', async () => {
    const before = { payment_method: 'cash', credit_card_id: null };
    mockSql.mockResolvedValueOnce([{ id: STATEMENT_ID }]);
    mockSql.mockResolvedValueOnce([]);

    const res = await send('POST', {
      statementId: STATEMENT_ID,
      key: 'k1',
      fixType: 'to_credit',
      expenseId: EXPENSE_ID,
      before,
    });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(calls()).toEqual([
      {
        text: 'SELECT id FROM card_statements WHERE id = ?',
        values: [STATEMENT_ID],
      },
      {
        text: 'INSERT INTO card_statement_fixes (statement_id, line_key, fix_type, expense_id, before) VALUES (?, ?, ?, ?, ?::jsonb) ON CONFLICT (statement_id, line_key) DO UPDATE SET fix_type = EXCLUDED.fix_type, expense_id = EXCLUDED.expense_id, before = EXCLUDED.before',
        values: [
          STATEMENT_ID,
          'k1',
          'to_credit',
          EXPENSE_ID,
          JSON.stringify(before),
        ],
      },
    ]);
  });

  it('stores null for the expense and the before values when they are absent', async () => {
    mockSql.mockResolvedValueOnce([{ id: STATEMENT_ID }]);
    mockSql.mockResolvedValueOnce([]);

    const res = await send('POST', {
      statementId: STATEMENT_ID,
      key: 'k1',
      fixType: 'register',
    });

    expect(res.status).toBe(200);
    expect(calls()[1].values).toEqual([
      STATEMENT_ID,
      'k1',
      'register',
      null,
      null,
    ]);
  });

  it('rejects a bad body with the Spanish details and writes nothing', async () => {
    const res = await send('POST', {
      statementId: 'no-es-uuid',
      key: '',
      fixType: 'otro',
      expenseId: 'tampoco',
    });

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      code: 'invalid',
      error: 'Datos inválidos',
      details: {
        statementId: ['El extracto no es válido'],
        key: ['La línea es obligatoria'],
        fixType: ['El tipo de arreglo no es válido'],
        expenseId: ['El gasto no es válido'],
      },
    });
    expect(mockSql).not.toHaveBeenCalled();
  });

  it('rejects a body that is not JSON', async () => {
    const res = await send('POST', 'esto no es json');

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      code: 'invalid',
      error: 'Datos inválidos',
      details: {},
    });
    expect(mockSql).not.toHaveBeenCalled();
  });

  it('answers 404 for an unknown statement and writes nothing', async () => {
    mockSql.mockResolvedValueOnce([]);

    const res = await send('POST', {
      statementId: STATEMENT_ID,
      key: 'k1',
      fixType: 'amount',
    });

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      code: 'statement_not_found',
      error: 'Extracto no encontrado',
    });
    expect(mockSql).toHaveBeenCalledTimes(1);
  });

  it('answers 500 when the fix could not be saved', async () => {
    mockSql.mockResolvedValueOnce([{ id: STATEMENT_ID }]);
    mockSql.mockRejectedValueOnce(new Error('sin red'));

    const res = await send('POST', {
      statementId: STATEMENT_ID,
      key: 'k1',
      fixType: 'move_card',
    });

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      code: 'not_saved',
      error: 'No se pudo guardar',
    });
  });

  it('asks to set the tables up when the fixes table is missing', async () => {
    mockSql.mockResolvedValueOnce([{ id: STATEMENT_ID }]);
    mockSql.mockRejectedValueOnce({ code: '42P01' });

    const res = await send('POST', {
      statementId: STATEMENT_ID,
      key: 'k1',
      fixType: 'move_card',
    });

    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      code: 'missing_tables',
      error: 'Falta preparar la conciliación',
    });
  });
});

describe('DELETE /api/card-statements/fixes', () => {
  it('removes the fix and answers 200 every time it is repeated', async () => {
    mockSql.mockResolvedValue([]);

    const first = await send('DELETE', {
      statementId: STATEMENT_ID,
      key: 'k1',
    });
    const second = await send('DELETE', {
      statementId: STATEMENT_ID,
      key: 'k1',
    });

    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ ok: true });
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({ ok: true });
    const text =
      'DELETE FROM card_statement_fixes WHERE statement_id = ? AND line_key = ?';
    expect(calls()).toEqual([
      { text, values: [STATEMENT_ID, 'k1'] },
      { text, values: [STATEMENT_ID, 'k1'] },
    ]);
  });

  it('rejects a bad body with the same full body', async () => {
    const res = await send('DELETE', { statementId: 'x', key: '' });

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      code: 'invalid',
      error: 'Datos inválidos',
      details: {
        statementId: ['El extracto no es válido'],
        key: ['La línea es obligatoria'],
      },
    });
    expect(mockSql).not.toHaveBeenCalled();
  });

  it('answers 500 when the delete fails', async () => {
    mockSql.mockRejectedValueOnce(new Error('sin red'));

    const res = await send('DELETE', { statementId: STATEMENT_ID, key: 'k1' });

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      code: 'not_saved',
      error: 'No se pudo guardar',
    });
  });
});
