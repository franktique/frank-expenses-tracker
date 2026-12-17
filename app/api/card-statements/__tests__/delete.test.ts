/**
 * @jest-environment node
 */
const mockSql = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

const mockReadPdf = jest.fn();
jest.mock('@/lib/card-statements/pdf', () => ({
  PdfPasswordError: class extends Error {},
  readPdf: (...args: unknown[]) => mockReadPdf(...args),
}));
const mockReadStatement = jest.fn();
jest.mock('@/lib/card-statements/readers', () => ({
  ReadError: jest.requireActual('@/lib/card-statements/readers').ReadError,
  readStatement: (...args: unknown[]) => mockReadStatement(...args),
}));

import { NextRequest } from 'next/server';
import { line, statement } from '@/lib/card-statements/__tests__/factory';
import { DELETE } from '../[id]/route';
import { POST as upload } from '../upload/route';

const ID = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b';
const texts = () =>
  mockSql.mock.calls.map(([strings]) =>
    (strings as string[]).join('?').replace(/\s+/g, ' ')
  );

beforeEach(() => {
  mockSql.mockReset();
  mockReadPdf.mockReset().mockResolvedValue([]);
  mockReadStatement.mockReset().mockReturnValue(statement([line()]));
});

describe('DELETE /api/card-statements/[id]', () => {
  it('quita solo el extracto; decisiones y arreglos caen en cascada', async () => {
    mockSql.mockResolvedValue([]);
    const res = await DELETE(
      new NextRequest('http://t/api/card-statements/x', { method: 'DELETE' }),
      { params: Promise.resolve({ id: ID }) }
    );
    expect([res.status, await res.json()]).toEqual([200, { ok: true }]);
    expect(texts()).toEqual(['DELETE FROM card_statements WHERE id = ?']);
    expect(mockSql.mock.calls[0].slice(1)).toEqual([ID]);
  });

  it('nunca escribe en las deudas', async () => {
    mockSql.mockResolvedValue([]);
    await DELETE(
      new NextRequest('http://t/api/card-statements/x', { method: 'DELETE' }),
      { params: Promise.resolve({ id: ID }) }
    );
    expect(texts().filter((t) => t.includes('debt_obligations'))).toEqual([]);
  });
});

describe('POST /api/card-statements/upload', () => {
  it('nunca escribe en las deudas', async () => {
    mockSql.mockImplementation((strings: string[]) =>
      Promise.resolve(
        strings.join('?').includes('INSERT INTO') ? [{ id: 's1' }] : []
      )
    );
    const form = new FormData();
    form.append('file', new File(['%PDF-1.7 x'], 'e.pdf'));
    const res = await upload(
      new NextRequest('http://t/api/card-statements/upload', {
        method: 'POST',
        body: form,
      })
    );
    expect(res.status).toBe(201);
    expect(texts().filter((t) => t.includes('debt_obligations'))).toEqual([]);
  });
});
