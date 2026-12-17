/**
 * @jest-environment node
 */
import {
  compareScenarios,
  createScenario,
  deleteScenario,
  duplicateScenario,
  getScenario,
  listScenarios,
  renameScenario,
  saveScenario,
} from '../api-client';
import type { ScenarioInput } from '@/types/business-projections';

const ID = '3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
const INPUT: ScenarioInput = {
  name: 'Meta',
  targetAmount: 1_000_000,
  calendar: { weeksPerMonth: 4, daysPerWeek: 5, hoursPerDay: 8 },
  splitMode: 'equal',
  streams: [{ name: 'Flujo 1', percentage: null, calendar: null }],
};

const fetchMock = jest.fn();
beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});

const reply = (status: number, body: unknown) =>
  fetchMock.mockResolvedValueOnce(
    new Response(JSON.stringify(body), { status })
  );
const error = (errorCode: string, errorDetails: unknown) => ({
  errorCode,
  message: 'm',
  errorDetails,
});

describe('outcomes', () => {
  it('ok carries the parsed body', async () => {
    reply(200, { scenarios: [] });
    expect(await listScenarios()).toEqual({
      kind: 'ok',
      data: { scenarios: [] },
    });
    expect(fetchMock).toHaveBeenCalledWith('/api/business-projections', {
      method: 'GET',
      headers: undefined,
      body: undefined,
    });
  });

  it('conflict carries currentRevision', async () => {
    reply(409, error('REVISION_CONFLICT', { currentRevision: 7 }));
    expect(await saveScenario(ID, 2, INPUT)).toEqual({
      kind: 'conflict',
      currentRevision: 7,
    });
  });

  it('notFound carries missingIds for compare', async () => {
    reply(404, error('SCENARIO_NOT_FOUND', { missingIds: [ID] }));
    expect(await compareScenarios([ID, 'b'])).toEqual({
      kind: 'notFound',
      missingIds: [ID],
    });
  });

  it('notFound without ids for a single scenario', async () => {
    reply(404, error('SCENARIO_NOT_FOUND', { id: ID }));
    expect(await getScenario(ID)).toEqual({
      kind: 'notFound',
      missingIds: undefined,
    });
  });

  it('unauthorized on 401 even without a JSON body', async () => {
    fetchMock.mockResolvedValueOnce(new Response('', { status: 401 }));
    expect(await getScenario(ID)).toEqual({ kind: 'unauthorized' });
  });

  it('validation carries the field issues', async () => {
    const fields = [{ path: 'name', code: 'NAME_REQUIRED', message: 'x' }];
    reply(400, error('VALIDATION_ERROR', { fields }));
    expect(await createScenario(INPUT)).toEqual({ kind: 'validation', fields });
  });

  it('migrationNeeded on TABLE_NOT_FOUND', async () => {
    reply(503, error('TABLE_NOT_FOUND', {}));
    expect(await listScenarios()).toEqual({ kind: 'migrationNeeded' });
  });

  it('error on INTERNAL_ERROR and on a network failure', async () => {
    reply(500, {
      errorCode: 'INTERNAL_ERROR',
      message: 'Error interno del servidor',
      errorDetails: {},
    });
    expect(await listScenarios()).toEqual({
      kind: 'error',
      message: 'Error interno del servidor',
    });
    fetchMock.mockRejectedValueOnce(new TypeError('offline'));
    expect(await listScenarios()).toEqual({
      kind: 'error',
      message: 'No se pudo conectar con el servidor',
    });
  });
});

describe('requests', () => {
  const jsonHeaders = { 'Content-Type': 'application/json' };

  it('createScenario POSTs the input', async () => {
    reply(201, {});
    await createScenario(INPUT);
    expect(fetchMock).toHaveBeenCalledWith('/api/business-projections', {
      method: 'POST',
      headers: jsonHeaders,
      body: JSON.stringify(INPUT),
    });
  });

  it('saveScenario PUTs the input with expectedRevision', async () => {
    reply(200, {});
    await saveScenario(ID, 2, INPUT);
    expect(fetchMock).toHaveBeenCalledWith(`/api/business-projections/${ID}`, {
      method: 'PUT',
      headers: jsonHeaders,
      body: JSON.stringify({ ...INPUT, expectedRevision: 2 }),
    });
  });

  it('renameScenario PATCHes name and expectedRevision', async () => {
    reply(200, {});
    await renameScenario(ID, 1, 'Nuevo');
    expect(fetchMock).toHaveBeenCalledWith(`/api/business-projections/${ID}`, {
      method: 'PATCH',
      headers: jsonHeaders,
      body: JSON.stringify({ name: 'Nuevo', expectedRevision: 1 }),
    });
  });

  it('deleteScenario and duplicateScenario use their verbs and paths', async () => {
    reply(200, {});
    await deleteScenario(ID);
    reply(201, {});
    await duplicateScenario(ID);
    expect(fetchMock.mock.calls.map((c) => [c[0], c[1].method])).toEqual([
      [`/api/business-projections/${ID}`, 'DELETE'],
      [`/api/business-projections/${ID}/duplicate`, 'POST'],
    ]);
  });

  it('compareScenarios sends ids and the optional ref', async () => {
    reply(200, {});
    await compareScenarios(['a', 'b'], 'b');
    reply(200, {});
    await compareScenarios(['a', 'b']);
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([
      '/api/business-projections/compare?ids=a%2Cb&ref=b',
      '/api/business-projections/compare?ids=a%2Cb',
    ]);
  });
});
