import {
  BUSINESS_PROJECTION_LIMITS,
  CALENDAR_RANGES,
} from '@/types/business-projections';
import type {
  Breakdown,
  PeriodAmounts,
  ScenarioInput,
  SplitMode,
} from '@/types/business-projections';
import { toHundredths } from './number-format';
import { divide, makeRational, multiply, roundToInteger } from './rational';
import type { Rational } from './rational';

/**
 * Calendar values and percentages are in hundredths (4 → 400, 33,33 % →
 * 3333); the target is whole pesos. `null` means "not entered or invalid".
 * Values outside their allowed range are treated as invalid too, so the
 * result never depends on the caller having validated first.
 */
export interface BreakdownInput {
  targetAmount: number | null;
  calendar: {
    weeksPerMonth: number | null;
    daysPerWeek: number | null;
    hoursPerDay: number | null;
  };
  splitMode: SplitMode;
  streams: Array<{
    percentage: number | null;
    calendar: {
      daysPerWeek: number | null;
      hoursPerDay: number | null;
    } | null;
  }>;
}

const NO_AMOUNTS: PeriodAmounts = {
  monthly: null,
  weekly: null,
  daily: null,
  hourly: null,
};

function validHundredths(
  value: number | null,
  min: number,
  max: number
): number | null {
  if (value === null || !Number.isInteger(value)) {
    return null;
  }
  return value >= min * 100 && value <= max * 100 ? value : null;
}

/** monthly ÷ weeks ÷ days ÷ hours; divisors are in hundredths. */
function amountsFor(
  monthly: Rational | null,
  weeks: number | null,
  days: number | null,
  hours: number | null
): PeriodAmounts {
  if (monthly === null) {
    return NO_AMOUNTS;
  }
  const hundred = makeRational(100);
  const divideBy = (value: Rational | null, hundredths: number | null) =>
    value === null || hundredths === null
      ? null
      : divide(multiply(value, hundred), makeRational(hundredths));

  const weekly = divideBy(monthly, weeks);
  const daily = divideBy(weekly, days);
  const hourly = divideBy(daily, hours);
  const round = (value: Rational | null) =>
    value === null ? null : roundToInteger(value);
  return {
    monthly: roundToInteger(monthly),
    weekly: round(weekly),
    daily: round(daily),
    hourly: round(hourly),
  };
}

/**
 * The only place amounts are derived. Totals always use the shared calendar;
 * a stream with its own calendar replaces days and hours only (never weeks).
 */
export function computeBreakdown(input: BreakdownInput): Breakdown {
  const { weeksPerMonth, daysPerWeek, hoursPerDay } = CALENDAR_RANGES;
  const weeks = validHundredths(
    input.calendar.weeksPerMonth,
    weeksPerMonth.min,
    weeksPerMonth.max
  );
  const days = validHundredths(
    input.calendar.daysPerWeek,
    daysPerWeek.min,
    daysPerWeek.max
  );
  const hours = validHundredths(
    input.calendar.hoursPerDay,
    hoursPerDay.min,
    hoursPerDay.max
  );

  const target =
    input.targetAmount !== null &&
    Number.isInteger(input.targetAmount) &&
    input.targetAmount >= 1 &&
    input.targetAmount <= BUSINESS_PROJECTION_LIMITS.TARGET_MAX
      ? makeRational(input.targetAmount)
      : null;

  const totals = amountsFor(target, weeks, days, hours);

  const percentages = input.streams.map((stream) =>
    input.splitMode === 'percentage'
      ? validHundredths(stream.percentage, 0, 100)
      : null
  );

  const streams = input.streams.map((stream, index): PeriodAmounts => {
    let share: Rational | null;
    if (input.splitMode === 'equal') {
      share = makeRational(1, input.streams.length);
    } else {
      const percentage = percentages[index];
      share = percentage === null ? null : makeRational(percentage, 10_000);
    }
    if (target === null || share === null) {
      return NO_AMOUNTS;
    }
    const own = stream.calendar;
    const streamDays = own
      ? validHundredths(own.daysPerWeek, daysPerWeek.min, daysPerWeek.max)
      : days;
    const streamHours = own
      ? validHundredths(own.hoursPerDay, hoursPerDay.min, hoursPerDay.max)
      : hours;
    return amountsFor(multiply(target, share), weeks, streamDays, streamHours);
  });

  return { totals, streams, split: computeSplit(input, percentages) };
}

function computeSplit(
  input: BreakdownInput,
  percentages: Array<number | null>
): Breakdown['split'] {
  if (input.splitMode === 'equal') {
    return { complete: true, totalPercentage: 100, gap: 0 };
  }
  if (percentages.some((value) => value === null)) {
    return { complete: false, totalPercentage: null, gap: null };
  }
  const total = percentages.reduce<number>(
    (sum, value) => sum + (value ?? 0),
    0
  );
  return {
    complete:
      Math.abs(10_000 - total) <=
      BUSINESS_PROJECTION_LIMITS.PERCENT_TOLERANCE_HUNDREDTHS,
    totalPercentage: total / 100,
    gap: (10_000 - total) / 100,
  };
}

function orNull(value: number): number | null {
  const parsed = toHundredths(value);
  return parsed.ok ? parsed.value : null;
}

/** Stored inputs (JSON numbers) → calculation input, never via `x * 100`. */
export function scenarioToBreakdownInput(input: ScenarioInput): BreakdownInput {
  return {
    targetAmount: Number.isSafeInteger(input.targetAmount)
      ? input.targetAmount
      : null,
    calendar: {
      weeksPerMonth: orNull(input.calendar.weeksPerMonth),
      daysPerWeek: orNull(input.calendar.daysPerWeek),
      hoursPerDay: orNull(input.calendar.hoursPerDay),
    },
    splitMode: input.splitMode,
    streams: input.streams.map((stream) => ({
      percentage: stream.percentage === null ? null : orNull(stream.percentage),
      calendar: stream.calendar
        ? {
            daysPerWeek: orNull(stream.calendar.daysPerWeek),
            hoursPerDay: orNull(stream.calendar.hoursPerDay),
          }
        : null,
    })),
  };
}
