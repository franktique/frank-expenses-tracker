import type {
  Scenario,
  ScenarioInput,
  SplitMode,
} from '@/types/business-projections';
import { BUSINESS_PROJECTION_LIMITS } from '@/types/business-projections';
import type { BreakdownInput } from './calculate';
import { nextStreamName } from './names';
import {
  formatDecimal,
  parseDecimal,
  parseTarget,
  reformatTarget,
} from './number-format';
import { addStream, equalSplitPercentages, removeStream } from './split';
import { validateDraft } from './validate';
import type { DraftValues } from './validate';

export type StreamCalendarField = 'daysPerWeek' | 'hoursPerDay';

export type CalendarField = 'weeksPerMonth' | 'daysPerWeek' | 'hoursPerDay';

/**
 * Editor state: the raw text of every field exactly as typed, the fields the
 * user already touched and the loaded revision (`null` for a new projection).
 * Parsed values are derived on demand so they can never go stale.
 */
export interface ProjectionDraft extends DraftValues {
  touched: Record<string, boolean>;
  revision: number | null;
}

const { DEFAULT_CALENDAR } = BUSINESS_PROJECTION_LIMITS;

export function createInitialDraft(): ProjectionDraft {
  return {
    name: '',
    target: '',
    weeksPerMonth: String(DEFAULT_CALENDAR.weeksPerMonth),
    daysPerWeek: String(DEFAULT_CALENDAR.daysPerWeek),
    hoursPerDay: String(DEFAULT_CALENDAR.hoursPerDay),
    splitMode: 'equal',
    streams: [{ name: 'Flujo 1', percentage: '', calendar: null }],
    touched: {},
    revision: null,
  };
}

export function setTarget(
  draft: ProjectionDraft,
  text: string
): ProjectionDraft {
  return {
    ...draft,
    target: text,
    touched: { ...draft.touched, target: true },
  };
}

/** Reformats only a valid value; an invalid one stays as typed. */
export function blurTarget(draft: ProjectionDraft): ProjectionDraft {
  return {
    ...draft,
    target: reformatTarget(draft.target),
    touched: { ...draft.touched, target: true },
  };
}

export function setCalendarField(
  draft: ProjectionDraft,
  field: CalendarField,
  text: string
): ProjectionDraft {
  return { ...draft, [field]: text };
}

function percentText(percent: number): string {
  return formatDecimal(Math.round(percent * 100));
}

/** Add a stream named "Flujo N"; in percentage mode it starts at 0 %. */
export function addDraftStream(draft: ProjectionDraft): ProjectionDraft {
  const max = BUSINESS_PROJECTION_LIMITS.STREAMS_MAX;
  if (draft.streams.length >= max) {
    return draft;
  }
  const name = nextStreamName(draft.streams.map((stream) => stream.name));
  const next = addStream(
    draft.streams.map((stream) => ({
      name: stream.name,
      percentage: null,
      calendar: null,
    })),
    draft.splitMode,
    name
  );
  const added = next[next.length - 1];
  return {
    ...draft,
    streams: [
      ...draft.streams,
      {
        name: added.name,
        percentage: added.percentage === null ? '' : String(added.percentage),
        calendar: null,
      },
    ],
  };
}

export function removeDraftStream(
  draft: ProjectionDraft,
  index: number
): ProjectionDraft {
  const kept = removeStream(
    draft.streams.map((stream) => ({
      name: stream.name,
      percentage: null,
      calendar: null,
    })),
    index
  );
  if (kept.length === draft.streams.length) {
    return draft;
  }
  return {
    ...draft,
    streams: draft.streams.filter((_, i) => i !== index),
  };
}

export function renameDraftStream(
  draft: ProjectionDraft,
  index: number,
  name: string
): ProjectionDraft {
  return {
    ...draft,
    streams: draft.streams.map((stream, i) =>
      i === index ? { ...stream, name } : stream
    ),
  };
}

export function setStreamPercentage(
  draft: ProjectionDraft,
  index: number,
  text: string
): ProjectionDraft {
  return {
    ...draft,
    streams: draft.streams.map((stream, i) =>
      i === index ? { ...stream, percentage: text } : stream
    ),
  };
}

/**
 * Own-calendar switch of one stream. Turning it on copies the shared days and
 * hours (both together, never weeks per month); turning it off drops them.
 */
export function setStreamOwnCalendar(
  draft: ProjectionDraft,
  index: number,
  enabled: boolean
): ProjectionDraft {
  return {
    ...draft,
    streams: draft.streams.map((stream, i) => {
      if (i !== index) {
        return stream;
      }
      if (!enabled) {
        return { ...stream, calendar: null };
      }
      return {
        ...stream,
        calendar: stream.calendar ?? {
          daysPerWeek: draft.daysPerWeek,
          hoursPerDay: draft.hoursPerDay,
        },
      };
    }),
  };
}

export function setStreamCalendarField(
  draft: ProjectionDraft,
  index: number,
  field: StreamCalendarField,
  text: string
): ProjectionDraft {
  return {
    ...draft,
    streams: draft.streams.map((stream, i) =>
      i === index && stream.calendar
        ? { ...stream, calendar: { ...stream.calendar, [field]: text } }
        : stream
    ),
  };
}

/** equal → percentage pre-fills equal shares; back to equal clears them. */
export function setSplitMode(
  draft: ProjectionDraft,
  mode: SplitMode
): ProjectionDraft {
  if (mode === draft.splitMode) {
    return draft;
  }
  const shares =
    mode === 'percentage' ? equalSplitPercentages(draft.streams.length) : [];
  return {
    ...draft,
    splitMode: mode,
    streams: draft.streams.map((stream, i) => ({
      ...stream,
      percentage: mode === 'percentage' ? percentText(shares[i]) : '',
    })),
  };
}

function hundredthsOrNull(text: string): number | null {
  const parsed = parseDecimal(text);
  return parsed.ok ? parsed.value : null;
}

/** Parsed values for `computeBreakdown`; unusable text becomes `null`. */
export function toBreakdownInput(draft: ProjectionDraft): BreakdownInput {
  const target = parseTarget(draft.target);
  return {
    targetAmount: target.ok ? target.value : null,
    calendar: {
      weeksPerMonth: hundredthsOrNull(draft.weeksPerMonth),
      daysPerWeek: hundredthsOrNull(draft.daysPerWeek),
      hoursPerDay: hundredthsOrNull(draft.hoursPerDay),
    },
    splitMode: draft.splitMode,
    streams: draft.streams.map((stream) => ({
      percentage:
        draft.splitMode === 'percentage'
          ? hundredthsOrNull(stream.percentage)
          : null,
      calendar: stream.calendar
        ? {
            daysPerWeek: hundredthsOrNull(stream.calendar.daysPerWeek),
            hoursPerDay: hundredthsOrNull(stream.calendar.hoursPerDay),
          }
        : null,
    })),
  };
}

function numberOf(text: string): number {
  const parsed = parseDecimal(text);
  return parsed.ok ? parsed.value / 100 : NaN;
}

/** The API body, or `null` while the draft cannot be saved. */
export function toScenarioInput(draft: ProjectionDraft): ScenarioInput | null {
  if (!validateDraft(draft).canSave) {
    return null;
  }
  const target = parseTarget(draft.target);
  if (!target.ok) {
    return null;
  }
  const percentMode = draft.splitMode === 'percentage';
  return {
    name: draft.name.trim(),
    targetAmount: target.value,
    calendar: {
      weeksPerMonth: numberOf(draft.weeksPerMonth),
      daysPerWeek: numberOf(draft.daysPerWeek),
      hoursPerDay: numberOf(draft.hoursPerDay),
    },
    splitMode: draft.splitMode,
    streams: draft.streams.map((stream) => ({
      name: stream.name.trim(),
      percentage: percentMode ? numberOf(stream.percentage) : null,
      calendar: stream.calendar
        ? {
            daysPerWeek: numberOf(stream.calendar.daysPerWeek),
            hoursPerDay: numberOf(stream.calendar.hoursPerDay),
          }
        : null,
    })),
  };
}

function valuesOf(draft: ProjectionDraft): DraftValues {
  const { touched: _touched, revision: _revision, ...values } = draft;
  return values;
}

/** True when any field differs from `baseline` (touched flags do not count). */
export function isDirty(
  draft: ProjectionDraft,
  baseline: ProjectionDraft = createInitialDraft()
): boolean {
  return JSON.stringify(valuesOf(draft)) !== JSON.stringify(valuesOf(baseline));
}

function decimalText(value: number): string {
  return formatDecimal(Math.round(value * 100));
}

/** The editor state of a saved scenario, loaded at its current revision. */
export function draftFromScenario(scenario: Scenario): ProjectionDraft {
  const percentMode = scenario.splitMode === 'percentage';
  return {
    name: scenario.name,
    target: reformatTarget(String(scenario.targetAmount)),
    weeksPerMonth: decimalText(scenario.calendar.weeksPerMonth),
    daysPerWeek: decimalText(scenario.calendar.daysPerWeek),
    hoursPerDay: decimalText(scenario.calendar.hoursPerDay),
    splitMode: scenario.splitMode,
    streams: scenario.streams.map((stream) => ({
      name: stream.name,
      percentage:
        percentMode && stream.percentage !== null
          ? decimalText(stream.percentage)
          : '',
      calendar: stream.calendar
        ? {
            daysPerWeek: decimalText(stream.calendar.daysPerWeek),
            hoursPerDay: decimalText(stream.calendar.hoursPerDay),
          }
        : null,
    })),
    touched: {},
    revision: scenario.revision,
  };
}

export function setName(draft: ProjectionDraft, name: string): ProjectionDraft {
  return { ...draft, name, touched: { ...draft.touched, name: true } };
}
