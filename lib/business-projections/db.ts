import { sql } from '@/lib/db';
import type {
  IncomeStream,
  Scenario,
  ScenarioInput,
  ScenarioSummary,
  SplitMode,
} from '@/types/business-projections';
import { copyName } from './names';
import { parseDecimal } from './number-format';

type Row = Record<string, unknown>;

export interface RenamedScenario {
  id: string;
  name: string;
  revision: number;
  updatedAt: string;
}

export type UpdateOutcome =
  | { kind: 'saved'; scenario: Scenario }
  | { kind: 'conflict'; currentRevision: number }
  | { kind: 'notFound' };

export type RenameOutcome =
  | { kind: 'saved'; renamed: RenamedScenario }
  | { kind: 'conflict'; currentRevision: number }
  | { kind: 'notFound' };

/**
 * NUMERIC arrives as a string ("4.33") or, through `row_to_json`, as a JSON
 * number; both go through the same decimal parser. Never `parseFloat` or
 * `* 100` (0.29 * 100 is 28.999999999999996).
 */
export function numericToHundredths(value: string | number): number {
  const parsed = parseDecimal(String(value));
  if (!parsed.ok) {
    throw new Error(`Invalid numeric value from the database: ${value}`);
  }
  return parsed.value;
}

function toNumber(value: string | number): number {
  return numericToHundredths(value) / 100;
}

function toIso(value: unknown): string {
  return (
    value instanceof Date ? value : new Date(String(value))
  ).toISOString();
}

function parseStreams(value: unknown): Row[] {
  return (typeof value === 'string' ? JSON.parse(value) : value) as Row[];
}

function mapStream(raw: Row): IncomeStream {
  const calendar = raw.calendar as Row | null;
  return {
    name: String(raw.name),
    percentage:
      raw.percentage === null || raw.percentage === undefined
        ? null
        : toNumber(raw.percentage as number),
    calendar: calendar
      ? {
          daysPerWeek: toNumber(calendar.daysPerWeek as number),
          hoursPerDay: toNumber(calendar.hoursPerDay as number),
        }
      : null,
  };
}

export function mapScenarioRow(row: Row): Scenario {
  return {
    id: String(row.id),
    name: String(row.name),
    targetAmount: Number(row.target_amount),
    calendar: {
      weeksPerMonth: toNumber(row.weeks_per_month as string),
      daysPerWeek: toNumber(row.days_per_week as string),
      hoursPerDay: toNumber(row.hours_per_day as string),
    },
    splitMode: row.split_mode as SplitMode,
    streams: parseStreams(row.streams).map(mapStream),
    revision: Number(row.revision),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function mapSummaryRow(row: Row): ScenarioSummary {
  return {
    id: String(row.id),
    name: String(row.name),
    targetAmount: Number(row.target_amount),
    streamCount: Number(row.stream_count),
    revision: Number(row.revision),
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export async function listScenarios(): Promise<ScenarioSummary[]> {
  const rows = await sql`
    SELECT id, name, target_amount, jsonb_array_length(streams) AS stream_count,
           revision, created_at, updated_at
      FROM business_projection_scenarios
     ORDER BY updated_at DESC`;
  return rows.map(mapSummaryRow);
}

export async function getScenario(id: string): Promise<Scenario | null> {
  const rows = await sql`
    SELECT * FROM business_projection_scenarios WHERE id = ${id}::uuid`;
  return rows[0] ? mapScenarioRow(rows[0]) : null;
}

export async function getScenariosByIds(ids: string[]): Promise<Scenario[]> {
  const rows = await sql`
    SELECT * FROM business_projection_scenarios
     WHERE id = ANY(${ids}::uuid[])`;
  return rows.map(mapScenarioRow);
}

export async function insertScenario(input: ScenarioInput): Promise<Scenario> {
  const { calendar } = input;
  const rows = await sql`
    INSERT INTO business_projection_scenarios
      (name, target_amount, weeks_per_month, days_per_week, hours_per_day,
       split_mode, streams)
    VALUES
      (${input.name}, ${input.targetAmount}, ${calendar.weeksPerMonth},
       ${calendar.daysPerWeek}, ${calendar.hoursPerDay}, ${input.splitMode},
       ${JSON.stringify(input.streams)}::jsonb)
    RETURNING *`;
  return mapScenarioRow(rows[0]);
}

/**
 * Single statement (research R2): the UPDATE only matches the expected
 * revision, and the same statement reports the revision it found so the
 * caller can tell a conflict (409) from a deleted row (404).
 */
export async function updateScenario(
  id: string,
  expectedRevision: number,
  input: ScenarioInput
): Promise<UpdateOutcome> {
  const { calendar } = input;
  const rows = await sql`
    WITH existing AS (
      SELECT revision FROM business_projection_scenarios WHERE id = ${id}::uuid
    ), updated AS (
      UPDATE business_projection_scenarios
         SET name = ${input.name},
             target_amount = ${input.targetAmount},
             weeks_per_month = ${calendar.weeksPerMonth},
             days_per_week = ${calendar.daysPerWeek},
             hours_per_day = ${calendar.hoursPerDay},
             split_mode = ${input.splitMode},
             streams = ${JSON.stringify(input.streams)}::jsonb,
             revision = revision + 1,
             updated_at = now()
       WHERE id = ${id}::uuid AND revision = ${expectedRevision}
      RETURNING *
    )
    SELECT (SELECT row_to_json(updated) FROM updated) AS saved,
           (SELECT revision FROM existing) AS current_revision`;
  const { saved, current_revision: current } = rows[0] as Row;
  if (saved) {
    return { kind: 'saved', scenario: mapScenarioRow(saved as Row) };
  }
  return current === null || current === undefined
    ? { kind: 'notFound' }
    : { kind: 'conflict', currentRevision: Number(current) };
}

export async function renameScenario(
  id: string,
  expectedRevision: number,
  name: string
): Promise<RenameOutcome> {
  const rows = await sql`
    WITH existing AS (
      SELECT revision FROM business_projection_scenarios WHERE id = ${id}::uuid
    ), updated AS (
      UPDATE business_projection_scenarios
         SET name = ${name}, revision = revision + 1, updated_at = now()
       WHERE id = ${id}::uuid AND revision = ${expectedRevision}
      RETURNING id, name, revision, updated_at
    )
    SELECT (SELECT row_to_json(updated) FROM updated) AS saved,
           (SELECT revision FROM existing) AS current_revision`;
  const { saved, current_revision: current } = rows[0] as Row;
  if (saved) {
    const row = saved as Row;
    return {
      kind: 'saved',
      renamed: {
        id: String(row.id),
        name: String(row.name),
        revision: Number(row.revision),
        updatedAt: toIso(row.updated_at),
      },
    };
  }
  return current === null || current === undefined
    ? { kind: 'notFound' }
    : { kind: 'conflict', currentRevision: Number(current) };
}

export async function deleteScenario(id: string): Promise<string | null> {
  const rows = await sql`
    DELETE FROM business_projection_scenarios
     WHERE id = ${id}::uuid
    RETURNING id`;
  return rows[0] ? String(rows[0].id) : null;
}

/** Copy of the saved version, named "<name> (copia)", revision 0. */
export async function duplicateScenario(id: string): Promise<Scenario | null> {
  const source = await getScenario(id);
  if (!source) {
    return null;
  }
  return insertScenario({
    name: copyName(source.name),
    targetAmount: source.targetAmount,
    calendar: source.calendar,
    splitMode: source.splitMode,
    streams: source.streams,
  });
}
