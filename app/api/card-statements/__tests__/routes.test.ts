/**
 * @jest-environment node
 */
const mockSql = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

const mockReadPdf = jest.fn();
jest.mock('@/lib/card-statements/pdf', () => {
  class PdfPasswordError extends Error {
    constructor(public readonly attempted: boolean) {
      super();
    }
  }
  return {
    PdfPasswordError,
    readPdf: (...args: unknown[]) => mockReadPdf(...args),
  };
});
const mockReadStatement = jest.fn();
jest.mock('@/lib/card-statements/readers', () => ({
  ReadError: jest.requireActual('@/lib/card-statements/readers').ReadError,
  readStatement: (...args: unknown[]) => mockReadStatement(...args),
}));

import { NextRequest } from 'next/server';
import { line, statement } from '@/lib/card-statements/__tests__/factory';
import { PdfPasswordError } from '@/lib/card-statements/pdf';
import { ReadError } from '@/lib/card-statements/readers';
import { DELETE, PATCH } from '../[id]/route';
import { POST as decide } from '../decisions/route';
import { GET } from '../route';
import { POST as upload } from '../upload/route';

type Call = { text: string; values: unknown[] };
const calls = (): Call[] =>
  mockSql.mock.calls.map(([strings, ...values]) => ({
    text: (strings as string[]).join('?').replace(/\s+/g, ' '),
    values,
  }));
const callWith = (part: string) => calls().find((c) => c.text.includes(part));
const answer = (handler: (text: string, values: unknown[]) => unknown[]) =>
  mockSql.mockImplementation((strings: string[], ...values: unknown[]) =>
    Promise.resolve(handler(strings.join('?').replace(/\s+/g, ' '), values))
  );

const ID = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b';
const CARD_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const MISSING_TABLE = Object.assign(new Error('no existe'), { code: '42P01' });
const URL_BASE = 'http://t/api/card-statements';
const json = (method: string, body: unknown) =>
  new NextRequest(URL_BASE, {
    method,
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
let logged: jest.SpyInstance;

beforeEach(() => {
  mockSql.mockReset();
  mockReadPdf.mockReset().mockResolvedValue([]);
  mockReadStatement.mockReset();
  logged = jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => logged.mockRestore());

describe('GET /api/card-statements', () => {
  it('usa el período de la pestaña', async () => {
    answer((text) =>
      text.includes('FROM periods')
        ? [{ id: ID, name: 'Diciembre 2026', month: 11, year: 2026 }]
        : []
    );
    const res = await GET(
      new NextRequest(URL_BASE, { headers: { 'X-Period-Id': ID } })
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({
      period: { id: ID, month: 11, year: 2026 },
      statements: [],
    });
  });

  it('distingue cuando faltan las tablas de cuando algo se daña', async () => {
    mockSql.mockRejectedValue(MISSING_TABLE);
    const missing = await GET(new NextRequest(URL_BASE));
    expect(missing.status).toBe(409);
    expect((await missing.json()).code).toBe('missing_tables');
    mockSql.mockRejectedValue(new Error('sin red'));
    expect((await GET(new NextRequest(URL_BASE))).status).toBe(500);
  });
});

describe('POST /api/card-statements/upload', () => {
  const send = async (content: BlobPart | null, password?: string) => {
    const form = new FormData();
    if (content !== null) form.append('file', new File([content], 'e.pdf'));
    if (password) form.append('password', password);
    const res = await upload(
      new NextRequest(URL_BASE, { method: 'POST', body: form })
    );
    return { status: res.status, body: await res.json() };
  };
  const PDF = '%PDF-1.7 contenido';
  const saved = (existing: unknown[]) =>
    answer((text) => {
      if (text.includes('INSERT INTO')) return [{ id: 's1' }];
      return text.includes('SELECT id FROM card_statements') ? existing : [];
    });

  it('guarda lo leído y devuelve el resumen, sin el titular', async () => {
    saved([]);
    mockReadStatement.mockReturnValue(
      statement([line()], { minimumPayment: 50_000 })
    );
    const { status, body } = await send(PDF);
    expect(status).toBe(201);
    expect(body).toEqual({
      id: 's1',
      replaced: false,
      month: 11,
      year: 2026,
      bank: 'nu',
      lastFour: '1111',
      minimumPayment: 50_000,
      lines: 1,
      matches: true,
      foreignSections: [],
      totalBalance: 50_000,
      totalBalanceSource: 'computed',
      cutoff: '2026-11-19',
    });
    expect(mockReadPdf.mock.calls[0][1]).toBeUndefined();
  });

  it('al repetir el extracto dice que lo reemplazó', async () => {
    saved([{ id: 's1' }]);
    mockReadStatement.mockReturnValue(statement([]));
    const { status, body } = await send(PDF);
    expect([status, body.replaced]).toEqual([200, true]);
  });

  it('dice cuando la suma no da', async () => {
    saved([]);
    mockReadStatement.mockReturnValue(
      statement([], {
        sumChecks: [{ name: 'x', computed: 1, printed: 99, matches: false }],
      })
    );
    expect((await send(PDF)).body.matches).toBe(false);
  });

  it('rechaza lo que no es un PDF sin intentar leerlo', async () => {
    expect(await send(null)).toMatchObject({
      status: 400,
      body: { code: 'no_file' },
    });
    expect(await send('hola')).toMatchObject({
      status: 415,
      body: { code: 'not_pdf' },
    });
    expect(await send(new Uint8Array(4 * 1024 * 1024 + 1))).toMatchObject({
      status: 413,
      body: { code: 'too_large' },
    });
    expect(mockReadPdf).not.toHaveBeenCalled();
    expect(mockSql).not.toHaveBeenCalled();
  });

  it('pide la clave, y avisa si no es esa', async () => {
    mockReadPdf.mockRejectedValueOnce(new PdfPasswordError(false));
    expect((await send(PDF)).body.code).toBe('needs_password');
    mockReadPdf.mockRejectedValueOnce(new PdfPasswordError(true));
    expect((await send(PDF, '1234')).body.code).toBe('wrong_password');
    expect(mockReadPdf.mock.calls[1][1]).toBe('1234');
  });

  it('no guarda nada de un banco que no conoce', async () => {
    mockReadStatement.mockImplementation(() => {
      throw new ReadError('No reconozco este banco');
    });
    expect(await send(PDF)).toEqual({
      status: 422,
      body: { code: 'unrecognized', error: 'No reconozco este banco' },
    });
    expect(mockSql).not.toHaveBeenCalled();
  });

  it('si el PDF está dañado, no deja su contenido en el registro', async () => {
    mockReadPdf.mockRejectedValue(new Error('Persona Prueba 4000 1234'));
    const { status, body } = await send(PDF);
    expect([status, body.code]).toEqual([422, 'unreadable']);
    expect(JSON.stringify([body, logged.mock.calls])).not.toContain('Persona');
  });

  it('distingue cuando faltan las tablas de cuando no guardó', async () => {
    mockReadStatement.mockReturnValue(statement([]));
    mockSql.mockRejectedValue(MISSING_TABLE);
    expect(await send(PDF)).toMatchObject({
      status: 409,
      body: { code: 'missing_tables' },
    });
    mockSql.mockRejectedValue(new Error('sin red'));
    expect(await send(PDF)).toMatchObject({
      status: 500,
      body: { code: 'not_saved' },
    });
  });
});

describe('PATCH y DELETE /api/card-statements/[id]', () => {
  it('cambia solo lo que llega', async () => {
    mockSql.mockResolvedValue([{ id: ID }]);
    const res = await PATCH(json('PATCH', { creditCardId: CARD_ID }), ctx(ID));
    expect(res.status).toBe(200);
    expect(calls()[0].values).toEqual([true, CARD_ID, false, null, ID]);
  });

  it('puede dejar el extracto sin categoría', async () => {
    mockSql.mockResolvedValue([{ id: ID }]);
    await PATCH(json('PATCH', { paymentCategoryId: null }), ctx(ID));
    expect(calls()[0].values).toEqual([false, null, true, null, ID]);
  });

  it.each([
    ['no-es-uuid', {}],
    [ID, { otro: 1 }],
    [ID, { creditCardId: 'x' }],
    [ID, 'esto no es json'],
  ])('rechaza datos inválidos (%s, %j)', async (id, body) => {
    const res = await PATCH(json('PATCH', body), ctx(id));
    expect(res.status).toBe(400);
    expect(mockSql).not.toHaveBeenCalled();
  });

  it('dice cuando el extracto ya no existe o la base falla', async () => {
    mockSql.mockResolvedValueOnce([]);
    expect((await PATCH(json('PATCH', {}), ctx(ID))).status).toBe(404);
    mockSql.mockRejectedValueOnce(new Error('sin red'));
    expect((await PATCH(json('PATCH', {}), ctx(ID))).status).toBe(500);
  });

  it('quita el extracto y nada más', async () => {
    mockSql.mockResolvedValue([]);
    const res = await DELETE(json('DELETE', {}), ctx(ID));
    expect(res.status).toBe(200);
    expect(calls()).toEqual([
      { text: 'DELETE FROM card_statements WHERE id = ?', values: [ID] },
    ]);
    expect((await DELETE(json('DELETE', {}), ctx('x'))).status).toBe(400);
  });
});

describe('POST /api/card-statements/decisions', () => {
  it.each(['correct', 'disputed', 'is_match', 'not_match'])(
    'guarda "%s" sobre lo anterior',
    async (decision) => {
      mockSql.mockResolvedValue([]);
      const res = await decide(
        json('POST', { statementId: ID, key: 'k', decision })
      );
      expect(res.status).toBe(200);
      expect(calls()[0].text).toContain('ON CONFLICT (statement_id, line_key)');
      expect(calls()[0].values).toEqual([ID, 'k', decision]);
    }
  );

  it('null quita la marca', async () => {
    mockSql.mockResolvedValue([]);
    await decide(json('POST', { statementId: ID, key: 'k', decision: null }));
    expect(calls()[0].text).toContain('DELETE FROM card_statement_decisions');
  });

  it.each([
    { statementId: ID, key: 'k', decision: 'otra' },
    { statementId: ID, key: '', decision: 'correct' },
    { statementId: 'x', key: 'k', decision: 'correct' },
    'esto no es json',
  ])('rechaza %j', async (body) => {
    expect((await decide(json('POST', body))).status).toBe(400);
    expect(mockSql).not.toHaveBeenCalled();
  });

  it('avisa si no se pudo guardar', async () => {
    mockSql.mockRejectedValue(new Error('sin red'));
    const res = await decide(
      json('POST', { statementId: ID, key: 'k', decision: 'correct' })
    );
    expect(res.status).toBe(500);
  });
});
