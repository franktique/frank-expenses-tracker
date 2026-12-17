/**
 * @jest-environment node
 *
 * Runs against the dedicated test database only (jest.integration.config.js
 * fails when TEST_DATABASE_URL is missing or equals the real database).
 */
import { randomUUID } from 'crypto';
import { sql } from '@/lib/db';
import {
  GET as getOne,
  PUT,
  DELETE,
} from '@/app/api/business-projections/[id]/route';
import { GET as compare } from '@/app/api/business-projections/compare/route';
import { POST as create } from '@/app/api/business-projections/route';

const runId = randomUUID().slice(0, 8);
const created: string[] = [];

const input = (test: string, overrides: Record<string, unknown> = {}) => ({
  name: `int-${runId}-${test}`,
  targetAmount: 10_000_000,
  calendar: { weeksPerMonth: 4, daysPerWeek: 5, hoursPerDay: 8 },
  splitMode: 'equal',
  streams: [
    { name: 'Flujo 1', percentage: null, calendar: null },
    { name: 'Flujo 2', percentage: null, calendar: null },
  ],
  ...overrides,
});

const json = (method: string, body: unknown) =>
  new Request('http://test/api', {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
const context = (id: string) => ({ params: Promise.resolve({ id }) });

async function createScenario(body: Record<string, unknown>) {
  const response = await create(json('POST', body));
  expect(response.status).toBe(201);
  const scenario = await response.json();
  created.push(scenario.id);
  return scenario;
}

afterAll(async () => {
  for (const id of created) {
    await sql`DELETE FROM business_projection_scenarios WHERE id = ${id}::uuid`;
  }
});

describe('CHECK constraints', () => {
  // The API never produces these rows; the statements go straight to the
  // database on purpose, because the constraints are what is under test and
  // every one of them must be rejected (nothing is written).
  const badRows: Array<[string, () => Promise<unknown>]> = [
    [
      'target 0',
      () => sql`
        INSERT INTO business_projection_scenarios (name, target_amount, streams)
        VALUES (${`int-${runId}-bad-target`}, 0, '[{"name":"a"}]'::jsonb)`,
    ],
    [
      'weeks 5.5',
      () => sql`
        INSERT INTO business_projection_scenarios
          (name, target_amount, weeks_per_month, streams)
        VALUES (${`int-${runId}-bad-weeks`}, 1, 5.5, '[{"name":"a"}]'::jsonb)`,
    ],
    [
      'blank name',
      () => sql`
        INSERT INTO business_projection_scenarios (name, target_amount, streams)
        VALUES ('   ', 1, '[{"name":"a"}]'::jsonb)`,
    ],
    [
      'unknown split mode',
      () => sql`
        INSERT INTO business_projection_scenarios
          (name, target_amount, split_mode, streams)
        VALUES (${`int-${runId}-bad-mode`}, 1, 'other', '[{"name":"a"}]'::jsonb)`,
    ],
    [
      'no streams',
      () => sql`
        INSERT INTO business_projection_scenarios (name, target_amount, streams)
        VALUES (${`int-${runId}-bad-streams`}, 1, '[]'::jsonb)`,
    ],
  ];

  it.each(badRows)('rejects %s', async (_label, insert) => {
    await expect(insert()).rejects.toThrow(/check constraint/i);
  });
});

describe('exact decimals (SC-005)', () => {
  it('reopens 4,33 and 5,5 exactly', async () => {
    const saved = await createScenario(
      input('round-trip', {
        calendar: { weeksPerMonth: 4.33, daysPerWeek: 5.5, hoursPerDay: 7.25 },
      })
    );

    const reopened = await (
      await getOne(new Request('http://t'), context(saved.id))
    ).json();

    expect(reopened.calendar).toEqual({
      weeksPerMonth: 4.33,
      daysPerWeek: 5.5,
      hoursPerDay: 7.25,
    });
  });

  it('reopens stream percentages 0.29 and 99.71 exactly', async () => {
    const saved = await createScenario(
      input('percentages', {
        splitMode: 'percentage',
        streams: [
          { name: 'A', percentage: 0.29, calendar: null },
          { name: 'B', percentage: 99.71, calendar: null },
        ],
      })
    );

    const reopened = await (
      await getOne(new Request('http://t'), context(saved.id))
    ).json();

    expect(
      reopened.streams.map((s: { percentage: number }) => s.percentage)
    ).toEqual([0.29, 99.71]);
  });
});

describe('revision control', () => {
  it('two saves from the same revision: one 200, one 409', async () => {
    const saved = await createScenario(input('race'));
    const save = (name: string) =>
      PUT(
        json('PUT', {
          ...input('race'),
          name,
          expectedRevision: saved.revision,
        }),
        context(saved.id)
      );

    const responses = await Promise.all([
      save(`int-${runId}-race-a`),
      save(`int-${runId}-race-b`),
    ]);

    expect(responses.map((r) => r.status).sort()).toEqual([200, 409]);
    const loser = responses.find((r) => r.status === 409)!;
    expect(await loser.json()).toEqual({
      errorCode: 'REVISION_CONFLICT',
      message: 'Este escenario cambió desde que lo abriste',
      errorDetails: { currentRevision: 1 },
    });
    const stored = await (
      await getOne(new Request('http://t'), context(saved.id))
    ).json();
    expect(stored.revision).toBe(1);
  });

  it('delete then save answers 404', async () => {
    const saved = await createScenario(input('deleted'));
    const removed = await DELETE(new Request('http://t'), context(saved.id));
    expect(removed.status).toBe(200);

    const response = await PUT(
      json('PUT', { ...input('deleted'), expectedRevision: 0 }),
      context(saved.id)
    );

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({
      errorCode: 'SCENARIO_NOT_FOUND',
      message: 'El escenario no existe o fue eliminado',
      errorDetails: { id: saved.id },
    });
  });
});

describe('compare', () => {
  it('returns the saved versions only', async () => {
    const a = await createScenario(
      input('cmp-a', { targetAmount: 10_000_000 })
    );
    const b = await createScenario(
      input('cmp-b', { targetAmount: 20_000_000 })
    );

    // An edit that was never saved cannot reach the comparison: only the
    // saved target of B is used.
    const response = await compare(
      new Request(
        `http://t/api/business-projections/compare?ids=${a.id},${b.id}`
      )
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.scenarios.map((s: { id: string }) => s.id)).toEqual([
      a.id,
      b.id,
    ]);
    expect(body.scenarios[1].targetAmount).toBe(20_000_000);
    expect(body.scenarios[1].differences.hourly).toEqual({
      pesos: 62_500,
      percent: 100,
    });

    const resaved = await PUT(
      json('PUT', {
        ...input('cmp-b', { targetAmount: 30_000_000 }),
        expectedRevision: 0,
      }),
      context(b.id)
    );
    expect(resaved.status).toBe(200);
    const after = await (
      await compare(
        new Request(
          `http://t/api/business-projections/compare?ids=${a.id},${b.id}`
        )
      )
    ).json();
    expect(after.scenarios[1].targetAmount).toBe(30_000_000);
  });
});
