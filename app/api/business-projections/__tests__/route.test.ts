/**
 * @jest-environment node
 */
const mockSql = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

import { GET, POST } from '../route';
import {
  BODY,
  BREAKDOWN,
  ID,
  NOW,
  SAVED,
  dbRow,
  jsonRequest,
} from './fixtures';

const text = (call: unknown[]) =>
  (call[0] as TemplateStringsArray).join('?').replace(/\s+/g, ' ').trim();

beforeEach(() => {
  mockSql.mockReset();
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('GET /api/business-projections', () => {
  it('lists summaries ordered by updated_at DESC', async () => {
    mockSql.mockResolvedValueOnce([
      {
        id: ID,
        name: 'Meta conservadora',
        target_amount: '10000000',
        stream_count: 2,
        revision: 0,
        created_at: new Date(NOW),
        updated_at: new Date(NOW),
      },
    ]);

    const res = await GET();

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      scenarios: [
        {
          id: ID,
          name: 'Meta conservadora',
          targetAmount: 10_000_000,
          streamCount: 2,
          revision: 0,
          createdAt: NOW,
          updatedAt: NOW,
        },
      ],
    });
    expect(text(mockSql.mock.calls[0])).toContain('ORDER BY updated_at DESC');
  });

  it('answers 503 TABLE_NOT_FOUND when the migration has not run', async () => {
    mockSql.mockRejectedValueOnce(
      Object.assign(new Error('relation does not exist'), { code: '42P01' })
    );

    const res = await GET();

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      errorCode: 'TABLE_NOT_FOUND',
      message: 'Falta preparar la base de datos de proyecciones',
      errorDetails: { migrationEndpoint: '/api/migrate-business-projections' },
    });
  });

  it('answers 500 INTERNAL_ERROR on any other failure', async () => {
    mockSql.mockRejectedValueOnce(new Error('boom'));

    const res = await GET();

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      errorCode: 'INTERNAL_ERROR',
      message: 'Error interno del servidor',
      errorDetails: {},
    });
  });
});

describe('POST /api/business-projections', () => {
  it('creates a scenario and returns 201 with the exact breakdown', async () => {
    mockSql.mockResolvedValueOnce([dbRow()]);

    const res = await POST(jsonRequest('POST', BODY));

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ ...SAVED, breakdown: BREAKDOWN });
  });

  it('trims names before storing and ignores a sent breakdown', async () => {
    mockSql.mockResolvedValueOnce([dbRow()]);

    await POST(
      jsonRequest('POST', {
        ...BODY,
        name: '  Meta agresiva  ',
        streams: [
          { ...BODY.streams[0], name: ' Consultoría ' },
          { ...BODY.streams[1], name: 'Tienda online  ' },
        ],
        breakdown: { totals: 'ignored' },
      })
    );

    const values = mockSql.mock.calls[0].slice(1);
    expect(values).toEqual([
      'Meta agresiva',
      20_000_000,
      4,
      5,
      8,
      'percentage',
      JSON.stringify(BODY.streams),
    ]);
  });

  it('accepts percentage 0.29 and calendar 4.33', async () => {
    mockSql.mockResolvedValueOnce([dbRow()]);
    const res = await POST(
      jsonRequest('POST', {
        ...BODY,
        calendar: { weeksPerMonth: 4.33, daysPerWeek: 5, hoursPerDay: 8 },
        streams: [
          { name: 'A', percentage: 0.29, calendar: null },
          { name: 'B', percentage: 99.71, calendar: null },
        ],
      })
    );

    expect(res.status).toBe(201);
  });

  it('rejects an invalid body with the full VALIDATION_ERROR body', async () => {
    const res = await POST(
      jsonRequest('POST', {
        ...BODY,
        streams: [
          { name: 'A', percentage: 70, calendar: null },
          { name: 'B', percentage: 101, calendar: null },
        ],
      })
    );

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      errorCode: 'VALIDATION_ERROR',
      message: 'Los datos del escenario no son válidos',
      errorDetails: {
        fields: [
          {
            path: 'streams.1.percentage',
            code: 'RANGE',
            message: 'Debe estar entre 0 y 100',
          },
        ],
      },
    });
    expect(mockSql).not.toHaveBeenCalled();
  });

  it('rejects calendar 4.335 with TOO_MANY_DECIMALS', async () => {
    const res = await POST(
      jsonRequest('POST', {
        ...BODY,
        calendar: { weeksPerMonth: 4.335, daysPerWeek: 5, hoursPerDay: 8 },
      })
    );

    expect(res.status).toBe(400);
    expect((await res.json()).errorDetails).toEqual({
      fields: [
        {
          path: 'calendar.weeksPerMonth',
          code: 'TOO_MANY_DECIMALS',
          message: 'Usa máximo dos decimales',
        },
      ],
    });
  });

  it('rejects a percentage in exponent notation (1e-7)', async () => {
    const res = await POST(
      jsonRequest(
        'POST',
        {
          ...BODY,
          streams: [
            { name: 'A', percentage: 1e-7, calendar: null },
            { name: 'B', percentage: 100, calendar: null },
          ],
        },
        'http://x/api'
      )
    );

    expect(res.status).toBe(400);
    expect((await res.json()).errorDetails).toEqual({
      fields: [
        {
          path: 'streams.0.percentage',
          code: 'DECIMAL_FORMAT',
          message: 'Escribe un número, por ejemplo 4,5',
        },
      ],
    });
  });

  it('rejects a number sent as a string ("4.33")', async () => {
    const res = await POST(
      jsonRequest('POST', {
        ...BODY,
        calendar: { weeksPerMonth: '4.33', daysPerWeek: 5, hoursPerDay: 8 },
      })
    );

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.errorCode).toBe('VALIDATION_ERROR');
    expect(body.message).toBe('Los datos del escenario no son válidos');
    expect(body.errorDetails).toEqual({
      fields: [
        {
          path: 'calendar.weeksPerMonth',
          code: 'INVALID_TYPE',
          message: 'Expected number, received string',
        },
      ],
    });
  });

  it('accepts a valid per-stream calendar and returns its exact breakdown', async () => {
    mockSql.mockResolvedValueOnce([dbRow()]);

    const res = await POST(jsonRequest('POST', BODY));

    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.breakdown.streams[0]).toEqual({
      monthly: 14_000_000,
      weekly: 3_500_000,
      daily: 1_166_667,
      hourly: 291_667,
    });
    expect(body.streams[0].calendar).toEqual({
      daysPerWeek: 3,
      hoursPerDay: 4,
    });
  });

  it('rejects a stream calendar that carries weeksPerMonth', async () => {
    const res = await POST(
      jsonRequest('POST', {
        ...BODY,
        streams: [
          {
            ...BODY.streams[0],
            calendar: { weeksPerMonth: 4, daysPerWeek: 3, hoursPerDay: 4 },
          },
          BODY.streams[1],
        ],
      })
    );

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.errorCode).toBe('VALIDATION_ERROR');
    expect(body.message).toBe('Los datos del escenario no son válidos');
    expect(
      body.errorDetails.fields.map((f: { path: string }) => f.path)
    ).toEqual(['streams.0.calendar']);
    expect(mockSql).not.toHaveBeenCalled();
  });

  it.each([
    ['hoursPerDay', { daysPerWeek: 3 }],
    ['daysPerWeek', { hoursPerDay: 4 }],
  ])('rejects a stream calendar missing %s', async (missing, calendar) => {
    const res = await POST(
      jsonRequest('POST', {
        ...BODY,
        streams: [{ ...BODY.streams[0], calendar }, BODY.streams[1]],
      })
    );

    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.errorCode).toBe('VALIDATION_ERROR');
    expect(body.errorDetails.fields).toEqual([
      {
        path: `streams.0.calendar.${missing}`,
        code: 'INVALID_TYPE',
        message: 'Required',
      },
    ]);
    expect(mockSql).not.toHaveBeenCalled();
  });

  it('rejects a body that is not JSON', async () => {
    const res = await POST(
      new Request('http://x/api', { method: 'POST', body: '{nope' })
    );

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      errorCode: 'VALIDATION_ERROR',
      message: 'Los datos del escenario no son válidos',
      errorDetails: {
        fields: [
          {
            path: '',
            code: 'INVALID_JSON',
            message: 'El cuerpo no es JSON válido',
          },
        ],
      },
    });
  });

  it('answers 503 TABLE_NOT_FOUND when the table is missing', async () => {
    mockSql.mockRejectedValueOnce({ code: '42P01' });

    const res = await POST(jsonRequest('POST', BODY));

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      errorCode: 'TABLE_NOT_FOUND',
      message: 'Falta preparar la base de datos de proyecciones',
      errorDetails: { migrationEndpoint: '/api/migrate-business-projections' },
    });
  });
});
