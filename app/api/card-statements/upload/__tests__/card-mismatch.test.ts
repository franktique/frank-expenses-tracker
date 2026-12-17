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
import { ReadError } from '@/lib/card-statements/readers';
import { POST } from '../route';

type Call = { text: string; values: unknown[] };
const calls = (): Call[] =>
  mockSql.mock.calls.map(([strings, ...values]) => ({
    text: (strings as string[]).join('?').replace(/\s+/g, ' '),
    values,
  }));
const inserts = () => calls().filter((c) => c.text.includes('INSERT INTO'));

const NU_1111 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const NU_2222 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const CARD_ROWS = [
  { id: NU_1111, bank_name: 'Nu', last_four_digits: '1111', is_active: true },
  { id: NU_2222, bank_name: 'Nu', last_four_digits: '2222', is_active: true },
];
const PDF = '%PDF-1.7 contenido';

/** Una base que conoce las dos tarjetas y guarda el extracto. */
const database = (existing: unknown[] = []) =>
  mockSql.mockImplementation((strings: string[]) => {
    const text = strings.join('?').replace(/\s+/g, ' ');
    if (text.includes('FROM credit_cards')) return Promise.resolve(CARD_ROWS);
    if (text.includes('INSERT INTO')) return Promise.resolve([{ id: 's1' }]);
    if (text.includes('SELECT id FROM card_statements'))
      return Promise.resolve(existing);
    return Promise.resolve([]);
  });

const send = async (fields: Record<string, string> = {}) => {
  const form = new FormData();
  form.append('file', new File([PDF], 'e.pdf'));
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  const res = await POST(
    new NextRequest('http://t/api/card-statements/upload', {
      method: 'POST',
      body: form,
    })
  );
  return { status: res.status, body: await res.json() };
};

beforeEach(() => {
  mockSql.mockReset();
  mockReadPdf.mockReset().mockResolvedValue([]);
  mockReadStatement
    .mockReset()
    .mockReturnValue(statement([line()], { minimumPayment: 50_000 }));
});

describe('POST /api/card-statements/upload con tarjeta esperada', () => {
  it('responde 409 card_mismatch y no guarda si el extracto es de otra tarjeta', async () => {
    database();
    const { status, body } = await send({ expectedCardId: NU_2222 });
    expect(status).toBe(409);
    expect(body).toEqual({
      code: 'card_mismatch',
      error:
        'Este extracto es de la tarjeta ···1111, no de ···2222. ¿Asociarlo a esta tarjeta?',
      bank: 'nu',
      lastFour: '1111',
      expectedLastFour: '2222',
    });
    expect(inserts()).toEqual([]);
  });

  it('con confirmCardId lo guarda asociado a esa tarjeta', async () => {
    database();
    const { status, body } = await send({
      expectedCardId: NU_2222,
      confirmCardId: NU_2222,
    });
    expect(status).toBe(201);
    expect(body.id).toBe('s1');
    const [insert] = inserts();
    // bank, last four, cutoff, month, year, credit_card_id, category, data,
    // y si la tarjeta la confirmó el dueño (manda sobre la anterior).
    expect(insert.values[5]).toBe(NU_2222);
    expect(insert.values[8]).toBe(true);
  });

  it('si el extracto es de la tarjeta esperada lo guarda normal', async () => {
    database();
    const { status } = await send({ expectedCardId: NU_1111 });
    expect(status).toBe(201);
    const [insert] = inserts();
    expect(insert.values[5]).toBe(NU_1111);
    expect(insert.values[8]).toBe(false);
  });

  it('sin expectedCardId no compara nada', async () => {
    database();
    const { status } = await send();
    expect(status).toBe(201);
    expect(inserts()).toHaveLength(1);
  });

  it('rechaza ids que no son uuid sin guardar', async () => {
    database();
    expect(await send({ expectedCardId: 'x' })).toEqual({
      status: 400,
      body: { code: 'invalid', error: 'Tarjeta inválida' },
    });
    expect(await send({ confirmCardId: 'x' })).toEqual({
      status: 400,
      body: { code: 'invalid', error: 'Tarjeta inválida' },
    });
    expect(mockSql).not.toHaveBeenCalled();
  });
});

describe('POST /api/card-statements/upload respuesta', () => {
  it('devuelve saldo total, corte y si reemplazó', async () => {
    database();
    mockReadStatement.mockReturnValue(
      statement([line()], {
        minimumPayment: 50_000,
        totalBalance: 1_250_000,
        totalBalanceSource: 'printed',
      })
    );
    expect(await send()).toEqual({
      status: 201,
      body: {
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
        totalBalance: 1_250_000,
        totalBalanceSource: 'printed',
        cutoff: '2026-11-19',
      },
    });
  });

  it('al subir otra vez el mismo corte responde 200 con replaced', async () => {
    database([{ id: 's1' }]);
    const { status, body } = await send();
    expect([status, body.replaced, body.id]).toEqual([200, true, 's1']);
  });

  it('un banco que no conoce da 422 y no guarda nada', async () => {
    mockReadStatement.mockImplementation(() => {
      throw new ReadError(
        'No reconozco este extracto. Por ahora leo tarjetas de Nu, Banco Falabella y Davivienda.'
      );
    });
    expect(await send({ expectedCardId: NU_1111 })).toEqual({
      status: 422,
      body: {
        code: 'unrecognized',
        error:
          'No reconozco este extracto. Por ahora leo tarjetas de Nu, Banco Falabella y Davivienda.',
      },
    });
    expect(mockSql).not.toHaveBeenCalled();
  });

  it('solo escribe los datos leídos, nunca el PDF', async () => {
    database();
    const parsed = statement([line()], { minimumPayment: 50_000 });
    mockReadStatement.mockReturnValue(parsed);
    await send();
    const [insert] = inserts();
    expect(insert.values[7]).toBe(JSON.stringify(parsed));
    expect(JSON.stringify(insert.values)).not.toContain('%PDF');
  });
});
