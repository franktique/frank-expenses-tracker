/**
 * @jest-environment node
 */
const mockSql = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

import { GET } from '../compare/route';
import { ID, ID_B, ID_C, NOW, dbRow } from './fixtures';

const call = (query: string) =>
  GET(new Request(`http://x/api/business-projections/compare?${query}`));

const VALIDATION = (fields: unknown[]) => ({
  errorCode: 'VALIDATION_ERROR',
  message: 'Los datos del escenario no son válidos',
  errorDetails: { fields },
});

const equalStreams = [
  { name: 'Flujo 1', percentage: null, calendar: null },
  { name: 'Flujo 2', percentage: null, calendar: null },
];

function equalRow(id: string, target: string) {
  return dbRow({
    id,
    name: `Escenario ${id.slice(0, 2)}`,
    target_amount: target,
    split_mode: 'equal',
    streams: equalStreams,
  });
}

beforeEach(() => mockSql.mockReset());

describe('GET /api/business-projections/compare', () => {
  it('compares two saved scenarios, reference first', async () => {
    mockSql.mockResolvedValueOnce([
      equalRow(ID_B, '20000000'),
      equalRow(ID, '10000000'),
    ]);

    const res = await call(`ids=${ID},${ID_B}`);

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.referenceId).toBe(ID);
    expect(body.scenarios.map((s: { id: string }) => s.id)).toEqual([ID, ID_B]);
    expect(body.scenarios[0].differences).toBeNull();
    expect(body.scenarios[1]).toEqual({
      id: ID_B,
      name: 'Escenario 4a',
      isReference: false,
      updatedAt: NOW,
      targetAmount: 20_000_000,
      totals: {
        monthly: 20_000_000,
        weekly: 5_000_000,
        daily: 1_000_000,
        hourly: 125_000,
      },
      streams: [
        {
          name: 'Flujo 1',
          monthly: 10_000_000,
          weekly: 2_500_000,
          daily: 500_000,
          hourly: 62_500,
        },
        {
          name: 'Flujo 2',
          monthly: 10_000_000,
          weekly: 2_500_000,
          daily: 500_000,
          hourly: 62_500,
        },
      ],
      differences: {
        target: { pesos: 10_000_000, percent: 100 },
        monthly: { pesos: 10_000_000, percent: 100 },
        weekly: { pesos: 2_500_000, percent: 100 },
        daily: { pesos: 500_000, percent: 100 },
        hourly: { pesos: 62_500, percent: 100 },
      },
    });
    expect(mockSql.mock.calls[0][1]).toEqual([ID, ID_B]);
  });

  it('honors ref', async () => {
    mockSql.mockResolvedValueOnce([
      equalRow(ID, '10000000'),
      equalRow(ID_B, '20000000'),
    ]);

    const body = await (await call(`ids=${ID},${ID_B}&ref=${ID_B}`)).json();

    expect(body.referenceId).toBe(ID_B);
    expect(body.scenarios.map((s: { id: string }) => s.id)).toEqual([ID_B, ID]);
    expect(body.scenarios[1].differences.hourly).toEqual({
      pesos: -62_500,
      percent: -50,
    });
  });

  it.each([
    [
      'fewer than 2 ids',
      `ids=${ID}`,
      'ids',
      'RANGE',
      'Elige entre 2 y 4 escenarios',
    ],
    ['no ids', '', 'ids', 'RANGE', 'Elige entre 2 y 4 escenarios'],
    [
      'more than 4 ids',
      `ids=${ID},${ID_B},${ID_C},${ID.replace('3f', '3e')},${ID.replace('3f', '3d')}`,
      'ids',
      'RANGE',
      'Elige entre 2 y 4 escenarios',
    ],
    [
      'repeated ids',
      `ids=${ID},${ID}`,
      'ids',
      'DUPLICATE',
      'No repitas escenarios',
    ],
    [
      'a malformed id',
      `ids=${ID},not-a-uuid`,
      'ids',
      'INVALID_UUID',
      'Hay identificadores que no son válidos',
    ],
    [
      'a ref outside ids',
      `ids=${ID},${ID_B}&ref=${ID_C}`,
      'ref',
      'NOT_IN_IDS',
      'La referencia debe ser uno de los escenarios elegidos',
    ],
  ])('answers 400 for %s', async (_label, query, path, code, message) => {
    const res = await call(query);

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual(VALIDATION([{ path, code, message }]));
    expect(mockSql).not.toHaveBeenCalled();
  });

  it('answers 404 with missingIds for scenarios that are gone', async () => {
    mockSql.mockResolvedValueOnce([equalRow(ID, '10000000')]);

    const res = await call(`ids=${ID},${ID_B},${ID_C}`);

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      errorCode: 'SCENARIO_NOT_FOUND',
      message: 'El escenario no existe o fue eliminado',
      errorDetails: { missingIds: [ID_B, ID_C] },
    });
  });

  it('answers 503 when the table is missing', async () => {
    mockSql.mockRejectedValueOnce({ code: '42P01' });

    const res = await call(`ids=${ID},${ID_B}`);

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({
      errorCode: 'TABLE_NOT_FOUND',
      message: 'Falta preparar la base de datos de proyecciones',
      errorDetails: { migrationEndpoint: '/api/migrate-business-projections' },
    });
  });
});
