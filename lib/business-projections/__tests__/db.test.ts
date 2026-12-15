/**
 * @jest-environment node
 */
const mockSql = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

import type { ScenarioInput } from '@/types/business-projections';
import {
  deleteScenario,
  duplicateScenario,
  getScenario,
  getScenariosByIds,
  insertScenario,
  listScenarios,
  mapScenarioRow,
  numericToHundredths,
  renameScenario,
  updateScenario,
} from '../db';

const ID = '3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f';
const NOW = '2026-12-15T14:00:00.000Z';

const text = (call: unknown[]) =>
  (call[0] as TemplateStringsArray).join('?').replace(/\s+/g, ' ').trim();
const values = (call: unknown[]) => call.slice(1);

const INPUT: ScenarioInput = {
  name: 'Meta agresiva',
  targetAmount: 20_000_000,
  calendar: { weeksPerMonth: 4.33, daysPerWeek: 5.5, hoursPerDay: 8 },
  splitMode: 'percentage',
  streams: [
    {
      name: 'Consultoría',
      percentage: 66.67,
      calendar: { daysPerWeek: 3, hoursPerDay: 4 },
    },
    { name: 'Tienda', percentage: 33.33, calendar: null },
  ],
};

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: ID,
    name: 'Meta agresiva',
    target_amount: '20000000',
    weeks_per_month: '4.33',
    days_per_week: '5.50',
    hours_per_day: '8.00',
    split_mode: 'percentage',
    streams: INPUT.streams,
    revision: 2,
    created_at: new Date(NOW),
    updated_at: new Date(NOW),
    ...overrides,
  };
}

const SCENARIO = {
  ...INPUT,
  id: ID,
  revision: 2,
  createdAt: NOW,
  updatedAt: NOW,
};

beforeEach(() => {
  mockSql.mockReset();
});

describe('numericToHundredths', () => {
  it.each([
    ['4.33', 433],
    ['5.50', 550],
    ['8.00', 800],
    ['0.29', 29],
    ['33.33', 3333],
    [0.29, 29],
    [33.33, 3333],
    [4, 400],
  ])('maps %p to %p hundredths without float math', (value, expected) => {
    expect(numericToHundredths(value)).toBe(expected);
  });

  it('throws on a value the database cannot hold', () => {
    expect(() => numericToHundredths('abc')).toThrow(
      'Invalid numeric value from the database: abc'
    );
  });
});

describe('mapScenarioRow', () => {
  it('maps NUMERIC strings, BIGINT and JSONB numbers exactly', () => {
    expect(
      mapScenarioRow(
        row({
          streams: [
            { name: 'A', percentage: 0.29, calendar: null },
            { name: 'B', percentage: 33.33, calendar: null },
          ],
        })
      )
    ).toEqual({
      id: ID,
      name: 'Meta agresiva',
      targetAmount: 20_000_000,
      calendar: { weeksPerMonth: 4.33, daysPerWeek: 5.5, hoursPerDay: 8 },
      splitMode: 'percentage',
      streams: [
        { name: 'A', percentage: 0.29, calendar: null },
        { name: 'B', percentage: 33.33, calendar: null },
      ],
      revision: 2,
      createdAt: NOW,
      updatedAt: NOW,
    });
  });

  it('accepts the row_to_json shape (numbers and ISO strings)', () => {
    expect(
      mapScenarioRow(
        row({
          target_amount: 20_000_000,
          weeks_per_month: 4.33,
          days_per_week: 5.5,
          hours_per_day: 8,
          created_at: NOW,
          updated_at: NOW,
        })
      )
    ).toEqual(SCENARIO);
  });

  it('keeps equal-mode percentages null and a stream calendar as is', () => {
    const streams = [
      {
        name: 'A',
        percentage: null,
        calendar: { daysPerWeek: 3.25, hoursPerDay: 4.5 },
      },
    ];
    expect(
      mapScenarioRow(row({ split_mode: 'equal', streams })).streams
    ).toEqual(streams);
  });

  it('parses streams delivered as JSON text', () => {
    expect(
      mapScenarioRow(row({ streams: JSON.stringify(INPUT.streams) })).streams
    ).toEqual(INPUT.streams);
  });
});

describe('listScenarios', () => {
  it('orders by updated_at DESC and maps summaries', async () => {
    mockSql.mockResolvedValueOnce([
      {
        id: ID,
        name: 'Meta',
        target_amount: '10000000',
        stream_count: 2,
        revision: 1,
        created_at: new Date(NOW),
        updated_at: new Date(NOW),
      },
    ]);

    expect(await listScenarios()).toEqual([
      {
        id: ID,
        name: 'Meta',
        targetAmount: 10_000_000,
        streamCount: 2,
        revision: 1,
        createdAt: NOW,
        updatedAt: NOW,
      },
    ]);
    expect(text(mockSql.mock.calls[0])).toContain('ORDER BY updated_at DESC');
  });
});

describe('getScenario', () => {
  it('returns the mapped scenario', async () => {
    mockSql.mockResolvedValueOnce([row()]);
    expect(await getScenario(ID)).toEqual(SCENARIO);
    expect(values(mockSql.mock.calls[0])).toEqual([ID]);
  });

  it('returns null when there is no row', async () => {
    mockSql.mockResolvedValueOnce([]);
    expect(await getScenario(ID)).toBeNull();
  });
});

describe('getScenariosByIds', () => {
  it('queries with id = ANY(...::uuid[])', async () => {
    mockSql.mockResolvedValueOnce([row()]);
    const found = await getScenariosByIds([ID]);

    expect(found).toEqual([SCENARIO]);
    expect(text(mockSql.mock.calls[0])).toContain('id = ANY(?::uuid[])');
    expect(values(mockSql.mock.calls[0])).toEqual([[ID]]);
  });
});

describe('insertScenario', () => {
  it('inserts the trimmed inputs and returns revision 0', async () => {
    mockSql.mockResolvedValueOnce([row({ revision: 0 })]);
    const saved = await insertScenario(INPUT);

    expect(saved).toEqual({ ...SCENARIO, revision: 0 });
    expect(values(mockSql.mock.calls[0])).toEqual([
      'Meta agresiva',
      20_000_000,
      4.33,
      5.5,
      8,
      'percentage',
      JSON.stringify(INPUT.streams),
    ]);
  });
});

describe('updateScenario', () => {
  it('runs one statement with a revision check on the update', async () => {
    mockSql.mockResolvedValueOnce([
      { saved: row({ revision: 3 }), current_revision: 2 },
    ]);
    const outcome = await updateScenario(ID, 2, INPUT);

    expect(outcome).toEqual({
      kind: 'saved',
      scenario: { ...SCENARIO, revision: 3 },
    });
    expect(mockSql).toHaveBeenCalledTimes(1);
    const statement = text(mockSql.mock.calls[0]);
    expect(statement).toContain('revision = revision + 1');
    expect(statement).toContain('updated_at = now()');
    expect(statement).toContain('AND revision = ?');
    expect(statement).toContain('AS saved');
    expect(statement).toContain('AS current_revision');
    expect(values(mockSql.mock.calls[0])).toEqual([
      ID,
      'Meta agresiva',
      20_000_000,
      4.33,
      5.5,
      8,
      'percentage',
      JSON.stringify(INPUT.streams),
      ID,
      2,
    ]);
  });

  it('is a conflict when the row exists with another revision', async () => {
    mockSql.mockResolvedValueOnce([{ saved: null, current_revision: 5 }]);
    expect(await updateScenario(ID, 2, INPUT)).toEqual({
      kind: 'conflict',
      currentRevision: 5,
    });
  });

  it('is not found when the row is gone', async () => {
    mockSql.mockResolvedValueOnce([{ saved: null, current_revision: null }]);
    expect(await updateScenario(ID, 2, INPUT)).toEqual({ kind: 'notFound' });
  });
});

describe('renameScenario', () => {
  it('returns the renamed summary with the new revision', async () => {
    mockSql.mockResolvedValueOnce([
      {
        saved: { id: ID, name: 'Nuevo', revision: 3, updated_at: NOW },
        current_revision: 2,
      },
    ]);

    expect(await renameScenario(ID, 2, 'Nuevo')).toEqual({
      kind: 'saved',
      renamed: { id: ID, name: 'Nuevo', revision: 3, updatedAt: NOW },
    });
    expect(text(mockSql.mock.calls[0])).toContain('AND revision = ?');
    expect(values(mockSql.mock.calls[0])).toEqual([ID, 'Nuevo', ID, 2]);
  });

  it('distinguishes conflict from not found', async () => {
    mockSql.mockResolvedValueOnce([{ saved: null, current_revision: 4 }]);
    expect(await renameScenario(ID, 2, 'Nuevo')).toEqual({
      kind: 'conflict',
      currentRevision: 4,
    });
    mockSql.mockResolvedValueOnce([{ saved: null, current_revision: null }]);
    expect(await renameScenario(ID, 2, 'Nuevo')).toEqual({ kind: 'notFound' });
  });
});

describe('deleteScenario', () => {
  it('returns the deleted id', async () => {
    mockSql.mockResolvedValueOnce([{ id: ID }]);
    expect(await deleteScenario(ID)).toBe(ID);
  });

  it('returns null when nothing was deleted', async () => {
    mockSql.mockResolvedValueOnce([]);
    expect(await deleteScenario(ID)).toBeNull();
  });
});

describe('duplicateScenario', () => {
  it('inserts a copy named with copyName at revision 0', async () => {
    mockSql
      .mockResolvedValueOnce([row()])
      .mockResolvedValueOnce([
        row({ id: 'new-id', name: 'Meta agresiva (copia)', revision: 0 }),
      ]);

    const copy = await duplicateScenario(ID);

    expect(copy).toEqual({
      ...SCENARIO,
      id: 'new-id',
      name: 'Meta agresiva (copia)',
      revision: 0,
    });
    expect(values(mockSql.mock.calls[1])[0]).toBe('Meta agresiva (copia)');
  });

  it('cuts a long name by graphemes so the copy name fits 100', async () => {
    const long = 'ñ'.repeat(100);
    mockSql.mockResolvedValueOnce([row({ name: long })]);
    mockSql.mockResolvedValueOnce([row({ revision: 0 })]);

    await duplicateScenario(ID);

    const name = values(mockSql.mock.calls[1])[0] as string;
    expect(name).toBe(`${'ñ'.repeat(100 - ' (copia)'.length)} (copia)`);
  });

  it('returns null and inserts nothing when the source is gone', async () => {
    mockSql.mockResolvedValueOnce([]);
    expect(await duplicateScenario(ID)).toBeNull();
    expect(mockSql).toHaveBeenCalledTimes(1);
  });
});
