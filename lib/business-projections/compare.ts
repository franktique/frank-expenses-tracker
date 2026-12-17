import type { PeriodAmounts, Scenario } from '@/types/business-projections';
import { computeBreakdown, scenarioToBreakdownInput } from './calculate';
import { toHundredths } from './number-format';
import {
  divide,
  makeRational,
  multiply,
  roundToDecimals,
  roundToInteger,
  subtract,
} from './rational';
import type { Rational } from './rational';

export type ComparedPeriod =
  | 'target'
  | 'monthly'
  | 'weekly'
  | 'daily'
  | 'hourly';

export interface Difference {
  pesos: number;
  percent: number;
}

export type Differences = Record<ComparedPeriod, Difference>;

export interface ComparedStream extends PeriodAmounts {
  name: string;
}

export interface ComparedScenario {
  id: string;
  name: string;
  isReference: boolean;
  updatedAt: string;
  targetAmount: number;
  totals: PeriodAmounts;
  streams: ComparedStream[];
  /** Against the reference, totals row only; `null` for the reference. */
  differences: Differences | null;
}

export interface Comparison {
  referenceId: string;
  scenarios: ComparedScenario[];
}

const PERIODS: ComparedPeriod[] = [
  'target',
  'monthly',
  'weekly',
  'daily',
  'hourly',
];

/** Hundredths of a saved calendar value (stored values are already valid). */
function hundredthsOf(value: number): number {
  const parsed = toHundredths(value);
  if (!parsed.ok) {
    throw new Error(`Invalid stored calendar value: ${value}`);
  }
  return parsed.value;
}

/**
 * Unrounded totals of a saved scenario: the target is the monthly amount;
 * each lower period divides the previous one exactly.
 */
function exactTotals(scenario: Scenario): Record<ComparedPeriod, Rational> {
  const { weeksPerMonth, daysPerWeek, hoursPerDay } = scenario.calendar;
  const hundred = makeRational(100);
  const per = (value: Rational, divisor: number) =>
    divide(multiply(value, hundred), makeRational(hundredthsOf(divisor)));

  const target = makeRational(scenario.targetAmount);
  const weekly = per(target, weeksPerMonth);
  const daily = per(weekly, daysPerWeek);
  const hourly = per(daily, hoursPerDay);
  return { target, monthly: target, weekly, daily, hourly };
}

function differencesAgainst(
  reference: Record<ComparedPeriod, Rational>,
  other: Record<ComparedPeriod, Rational>
): Differences {
  const entries = PERIODS.map((period) => {
    const delta = subtract(other[period], reference[period]);
    const ratio = multiply(divide(delta, reference[period]), makeRational(100));
    return [
      period,
      { pesos: roundToInteger(delta), percent: roundToDecimals(ratio, 2) },
    ] as const;
  });
  return Object.fromEntries(entries) as Differences;
}

/**
 * `saved` in the order of the requested ids. The reference goes first, the
 * rest keep their relative order. Differences are computed from unrounded
 * values and rounded once (pesos whole, percent two decimals).
 */
export function compareScenarios(
  saved: Scenario[],
  referenceId: string
): Comparison {
  const reference = saved.find((scenario) => scenario.id === referenceId);
  if (!reference) {
    throw new Error(`Reference scenario ${referenceId} is not in the list`);
  }
  const ordered = [
    reference,
    ...saved.filter((scenario) => scenario.id !== referenceId),
  ];
  const referenceTotals = exactTotals(reference);

  const scenarios = ordered.map((scenario): ComparedScenario => {
    const breakdown = computeBreakdown(scenarioToBreakdownInput(scenario));
    const isReference = scenario.id === referenceId;
    return {
      id: scenario.id,
      name: scenario.name,
      isReference,
      updatedAt: scenario.updatedAt,
      targetAmount: scenario.targetAmount,
      totals: breakdown.totals,
      streams: scenario.streams.map((stream, index) => ({
        name: stream.name,
        ...breakdown.streams[index],
      })),
      differences: isReference
        ? null
        : differencesAgainst(referenceTotals, exactTotals(scenario)),
    };
  });

  return { referenceId, scenarios };
}
