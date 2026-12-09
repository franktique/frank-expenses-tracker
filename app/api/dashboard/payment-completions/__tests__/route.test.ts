/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { PUT } from '../route';
import { sql } from '@/lib/db';

jest.mock('@/lib/db', () => ({
  sql: jest.fn(),
}));

const mockSql = sql as unknown as jest.Mock;

const CATEGORY_ID = '11111111-1111-4111-8111-111111111111';
const PERIOD_ID = '22222222-2222-4222-8222-222222222222';

const makeRequest = (body: unknown, raw = false) =>
  new NextRequest('http://localhost:3000/api/dashboard/payment-completions', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: raw ? (body as string) : JSON.stringify(body),
  });

const validBody = (completed: boolean) => ({
  category_id: CATEGORY_ID,
  period_id: PERIOD_ID,
  completed,
});

// Sentencias INSERT/DELETE ejecutadas (plantillas de sql``).
const writeStatements = () =>
  mockSql.mock.calls
    .map(([strings]) => (strings as string[]).join('?'))
    .filter((q) => /INSERT|DELETE/i.test(q));

describe('PUT /api/dashboard/payment-completions', () => {
  beforeEach(() => {
    mockSql.mockReset();
    jest.spyOn(console, 'error').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns 400 for invalid JSON', async () => {
    const res = await PUT(makeRequest('{not json', true));
    expect(res.status).toBe(400);
    expect(mockSql).not.toHaveBeenCalled();
  });

  it('returns 400 when completed is not a boolean', async () => {
    const res = await PUT(makeRequest({ ...validBody(true), completed: 'si' }));
    const data = await res.json();
    expect(res.status).toBe(400);
    expect(data.error).toBe('Datos inválidos');
    expect(data.details).toBeDefined();
  });

  it('returns 400 for an invalid UUID', async () => {
    const res = await PUT(
      makeRequest({ ...validBody(true), category_id: 'abc' })
    );
    const data = await res.json();
    expect(res.status).toBe(400);
    expect(data.error).toBe('Datos inválidos');
  });

  it('returns 404 when the period does not exist', async () => {
    mockSql.mockResolvedValueOnce([]);
    const res = await PUT(makeRequest(validBody(true)));
    expect(res.status).toBe(404);
    expect(writeStatements()).toEqual([]);
  });

  it('marks on a period that is not the global default (is_open = false)', async () => {
    mockSql
      .mockResolvedValueOnce([{ id: PERIOD_ID, is_open: false }])
      .mockResolvedValueOnce([]);
    const res = await PUT(makeRequest(validBody(true)));
    expect(res.status).toBe(200);
    expect(mockSql.mock.calls[0][0].join('?')).not.toMatch(/is_open/);
    expect(writeStatements()).toHaveLength(1);
  });

  it('creates the missing table (42P01) and retries the write', async () => {
    mockSql
      .mockResolvedValueOnce([{ id: PERIOD_ID }])
      .mockRejectedValueOnce({ code: '42P01' })
      .mockResolvedValue([]);
    const res = await PUT(makeRequest(validBody(true)));
    expect(res.status).toBe(200);
    const queries = mockSql.mock.calls.map(([q]) => q.join('?'));
    expect(queries[2]).toMatch(/CREATE TABLE IF NOT EXISTS/);
    expect(queries[3]).toMatch(/CREATE INDEX IF NOT EXISTS/);
    expect(queries[4]).toMatch(/INSERT INTO category_payment_completions/);
  });

  it('returns 404 when marking a category that does not exist (FK 23503)', async () => {
    mockSql
      .mockResolvedValueOnce([{ id: PERIOD_ID }])
      .mockRejectedValueOnce({ code: '23503' });
    const res = await PUT(makeRequest(validBody(true)));
    const data = await res.json();
    expect(res.status).toBe(404);
    expect(data.error).toBe('La categoría no existe');
  });

  it('upserts on mark and is idempotent', async () => {
    for (let i = 0; i < 2; i++) {
      mockSql
        .mockResolvedValueOnce([{ id: PERIOD_ID }])
        .mockResolvedValueOnce([]);
      const res = await PUT(makeRequest(validBody(true)));
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual(validBody(true));
    }
    expect(mockSql).toHaveBeenCalledTimes(4);
  });

  it('deletes on unmark, even without an existing row', async () => {
    mockSql
      .mockResolvedValueOnce([{ id: PERIOD_ID }])
      .mockResolvedValueOnce([]);
    const res = await PUT(makeRequest(validBody(false)));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(validBody(false));
    expect(mockSql).toHaveBeenCalledTimes(2);
  });

  it('returns 500 on unexpected errors', async () => {
    mockSql
      .mockResolvedValueOnce([{ id: PERIOD_ID }])
      .mockRejectedValueOnce(new Error('boom'));
    const res = await PUT(makeRequest(validBody(true)));
    const data = await res.json();
    expect(res.status).toBe(500);
    expect(data.error).toBe('No se pudo guardar el pago completado');
  });
});
