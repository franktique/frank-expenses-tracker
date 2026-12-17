import {
  BUSINESS_PROJECTION_LIMITS,
  BUSINESS_PROJECTION_MESSAGES,
  CALENDAR_RANGES,
} from '@/types/business-projections';
import type {
  ScenarioInput,
  SplitMode,
  ValidationCode,
  WarningCode,
} from '@/types/business-projections';
import { formatDecimal, parseDecimal, parseTarget } from './number-format';
import { findDuplicateIndexes, graphemeLength } from './names';

/** Raw text of every editor field, as typed. */
export interface DraftStreamValues {
  name: string;
  percentage: string;
  calendar: { daysPerWeek: string; hoursPerDay: string } | null;
}

export interface DraftValues {
  name: string;
  target: string;
  weeksPerMonth: string;
  daysPerWeek: string;
  hoursPerDay: string;
  splitMode: SplitMode;
  streams: DraftStreamValues[];
  /** Field paths the user already interacted with (`target`, `name`). */
  touched?: Record<string, boolean>;
}

export interface FieldError {
  code: ValidationCode;
  message: string;
}

export interface Notice<Code extends string> {
  code: Code;
  path: string;
  message: string;
}

export interface ValidationResult {
  fieldErrors: Record<string, FieldError>;
  warnings: Array<Notice<WarningCode>>;
  blockingReasons: Array<Notice<ValidationCode>>;
  splitNotice: string | null;
  canSave: boolean;
}

export interface ValidationOptions {
  /** Show required-field errors even if the field was not touched. */
  revealAll?: boolean;
}

export interface ScenarioIssue {
  path: string;
  code: string;
  message: string;
}

export function validationMessage(
  code: ValidationCode | WarningCode,
  params: Record<string, number | string> = {}
): string {
  return Object.entries(params).reduce(
    (text, [key, value]) => text.replace(`{${key}}`, String(value)),
    BUSINESS_PROJECTION_MESSAGES[code]
  );
}

type DecimalOutcome =
  | { ok: true; value: number }
  | { ok: false; code: ValidationCode; params?: Record<string, number> };

function decimalInRange(
  text: string,
  min: number,
  max: number
): DecimalOutcome {
  const parsed = parseDecimal(text);
  if (!parsed.ok) {
    return parsed;
  }
  if (parsed.value < min * 100 || parsed.value > max * 100) {
    return { ok: false, code: 'RANGE', params: { min, max } };
  }
  return parsed;
}

/** Message for a scenario name that cannot be saved, `null` when it can. */
export function validateScenarioName(name: string): string | null {
  const length = graphemeLength(name);
  if (length === 0) {
    return validationMessage('NAME_REQUIRED');
  }
  if (length > BUSINESS_PROJECTION_LIMITS.SCENARIO_NAME_MAX) {
    return validationMessage('NAME_TOO_LONG', {
      max: BUSINESS_PROJECTION_LIMITS.SCENARIO_NAME_MAX,
    });
  }
  return null;
}

export function validateDraft(
  draft: DraftValues,
  options: ValidationOptions = {}
): ValidationResult {
  const fieldErrors: ValidationResult['fieldErrors'] = {};
  const warnings: ValidationResult['warnings'] = [];
  const blockingReasons: ValidationResult['blockingReasons'] = [];
  const touched = draft.touched ?? {};

  const block = (
    path: string,
    code: ValidationCode,
    params: Record<string, number | string> = {},
    show = true
  ) => {
    const message = validationMessage(code, params);
    if (show) {
      fieldErrors[path] = { code, message };
    }
    blockingReasons.push({ code, path, message });
  };
  const reveal = (path: string) =>
    options.revealAll === true || touched[path] === true;

  // Target
  const target = parseTarget(draft.target);
  if (!target.ok) {
    block(
      'target',
      target.code,
      {},
      target.code !== 'TARGET_REQUIRED' || reveal('target')
    );
  }

  // Scenario name
  const nameLength = graphemeLength(draft.name);
  if (nameLength === 0) {
    block('name', 'NAME_REQUIRED', {}, reveal('name'));
  } else if (nameLength > BUSINESS_PROJECTION_LIMITS.SCENARIO_NAME_MAX) {
    block('name', 'NAME_TOO_LONG', {
      max: BUSINESS_PROJECTION_LIMITS.SCENARIO_NAME_MAX,
    });
  }

  // Shared calendar
  const calendarFields = [
    ['weeksPerMonth', draft.weeksPerMonth],
    ['daysPerWeek', draft.daysPerWeek],
    ['hoursPerDay', draft.hoursPerDay],
  ] as const;
  for (const [field, text] of calendarFields) {
    const { min, max } = CALENDAR_RANGES[field];
    const outcome = decimalInRange(text, min, max);
    if (!outcome.ok) {
      block(`calendar.${field}`, outcome.code, outcome.params);
    }
  }

  // Streams
  const count = draft.streams.length;
  if (count < BUSINESS_PROJECTION_LIMITS.STREAMS_MIN) {
    block('streams', 'STREAMS_MIN');
  } else if (count > BUSINESS_PROJECTION_LIMITS.STREAMS_MAX) {
    block('streams', 'STREAMS_MAX');
  }

  const percentMode = draft.splitMode === 'percentage';
  const percentages: Array<number | null> = [];

  draft.streams.forEach((stream, index) => {
    const base = `streams.${index}`;
    const length = graphemeLength(stream.name);
    if (length === 0) {
      block(`${base}.name`, 'NAME_REQUIRED');
    } else if (length > BUSINESS_PROJECTION_LIMITS.STREAM_NAME_MAX) {
      block(`${base}.name`, 'NAME_TOO_LONG', {
        max: BUSINESS_PROJECTION_LIMITS.STREAM_NAME_MAX,
      });
    }

    if (percentMode) {
      if (stream.percentage.trim() === '') {
        block(`${base}.percentage`, 'PERCENT_REQUIRED');
        percentages.push(null);
      } else {
        const outcome = decimalInRange(stream.percentage, 0, 100);
        if (outcome.ok) {
          percentages.push(outcome.value);
        } else {
          block(`${base}.percentage`, outcome.code, outcome.params);
          percentages.push(null);
        }
      }
    }

    if (stream.calendar) {
      for (const field of ['daysPerWeek', 'hoursPerDay'] as const) {
        const { min, max } = CALENDAR_RANGES[field];
        const outcome = decimalInRange(stream.calendar[field], min, max);
        if (!outcome.ok) {
          block(`${base}.calendar.${field}`, outcome.code, outcome.params);
        }
      }
    }
  });

  // Split total (percentage mode, only when every percentage is usable)
  let splitNotice: string | null = null;
  if (percentMode && count > 0 && percentages.every((p) => p !== null)) {
    const total = percentages.reduce<number>((sum, p) => sum + (p ?? 0), 0);
    const gap = 10_000 - total;
    if (
      Math.abs(gap) > BUSINESS_PROJECTION_LIMITS.PERCENT_TOLERANCE_HUNDREDTHS
    ) {
      splitNotice = `${validationMessage('SPLIT_INCOMPLETE')}: ${
        gap > 0 ? 'falta' : 'sobra'
      } ${formatDecimal(Math.abs(gap))} %`;
      blockingReasons.push({
        code: 'SPLIT_INCOMPLETE',
        path: 'split',
        message: splitNotice,
      });
    }
  }

  // Warnings never block
  findDuplicateIndexes(draft.streams.map((s) => s.name)).forEach((index) =>
    warnings.push({
      code: 'DUPLICATE_STREAM_NAME',
      path: `streams.${index}.name`,
      message: validationMessage('DUPLICATE_STREAM_NAME'),
    })
  );
  percentages.forEach((value, index) => {
    if (value === 0) {
      warnings.push({
        code: 'ZERO_PERCENT_STREAM',
        path: `streams.${index}.percentage`,
        message: validationMessage('ZERO_PERCENT_STREAM'),
      });
    }
  });

  return {
    fieldErrors,
    warnings,
    blockingReasons,
    splitNotice,
    canSave: blockingReasons.length === 0,
  };
}

function pathToApi(path: string): string {
  return path === 'target' ? 'targetAmount' : path;
}

/**
 * Server side: the same rules as the editor, applied to JSON numbers. The
 * target must be a safe integer (never read through `parseTarget`, where
 * "1.234" means 1234); every other number goes through `String(value)`.
 */
export function validateScenarioInput(input: ScenarioInput): ScenarioIssue[] {
  const percentMode = input.splitMode === 'percentage';
  const draft: DraftValues = {
    name: input.name,
    target: Number.isSafeInteger(input.targetAmount)
      ? String(input.targetAmount)
      : '?',
    weeksPerMonth: String(input.calendar.weeksPerMonth),
    daysPerWeek: String(input.calendar.daysPerWeek),
    hoursPerDay: String(input.calendar.hoursPerDay),
    splitMode: input.splitMode,
    streams: input.streams.map((stream) => ({
      name: stream.name,
      percentage:
        percentMode && stream.percentage !== null
          ? String(stream.percentage)
          : '',
      calendar: stream.calendar
        ? {
            daysPerWeek: String(stream.calendar.daysPerWeek),
            hoursPerDay: String(stream.calendar.hoursPerDay),
          }
        : null,
    })),
  };

  const result = validateDraft(draft, { revealAll: true });
  const issues: ScenarioIssue[] = result.blockingReasons.map((reason) => ({
    path: pathToApi(reason.path),
    code: reason.code,
    message: reason.message,
  }));

  if (!percentMode) {
    input.streams.forEach((stream, index) => {
      if (stream.percentage !== null) {
        issues.push({
          path: `streams.${index}.percentage`,
          code: 'PERCENT_NOT_ALLOWED',
          message: validationMessage('PERCENT_NOT_ALLOWED'),
        });
      }
    });
  }
  return issues;
}
