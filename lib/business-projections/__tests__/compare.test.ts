import type { Scenario } from '@/types/business-projections';
import { compareScenarios } from '../compare';

const NOW = '2026-12-15T14:00:00.000Z';

function scenario(
  id: string,
  targetAmount: number,
  overrides: Partial<Scenario> = {}
): Scenario {
  return {
    id,
    name: `Escenario ${id}`,
    revision: 0,
    createdAt: NOW,
    updatedAt: NOW,
    targetAmount,
    calendar: { weeksPerMonth: 4, daysPerWeek: 5, hoursPerDay: 8 },
    splitMode: 'equal',
    streams: [
      { name: 'Flujo 1', percentage: null, calendar: null },
      { name: 'Flujo 2', percentage: null, calendar: null },
    ],
    ...overrides,
  };
}

describe('compareScenarios', () => {
  it('computes the 100 % case: 10.000.000 vs 20.000.000', () => {
    const result = compareScenarios(
      [scenario('A', 10_000_000), scenario('B', 20_000_000)],
      'A'
    );

    expect(result).toEqual({
      referenceId: 'A',
      scenarios: [
        {
          id: 'A',
          name: 'Escenario A',
          isReference: true,
          updatedAt: NOW,
          targetAmount: 10_000_000,
          totals: {
            monthly: 10_000_000,
            weekly: 2_500_000,
            daily: 500_000,
            hourly: 62_500,
          },
          streams: [
            {
              name: 'Flujo 1',
              monthly: 5_000_000,
              weekly: 1_250_000,
              daily: 250_000,
              hourly: 31_250,
            },
            {
              name: 'Flujo 2',
              monthly: 5_000_000,
              weekly: 1_250_000,
              daily: 250_000,
              hourly: 31_250,
            },
          ],
          differences: null,
        },
        {
          id: 'B',
          name: 'Escenario B',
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
        },
      ],
    });
  });

  it('puts the reference first and keeps the ids order for the rest', () => {
    const result = compareScenarios(
      [
        scenario('A', 1_000_000),
        scenario('B', 2_000_000),
        scenario('C', 3_000_000),
      ],
      'C'
    );

    expect(result.referenceId).toBe('C');
    expect(result.scenarios.map((s) => s.id)).toEqual(['C', 'A', 'B']);
    expect(result.scenarios.map((s) => s.isReference)).toEqual([
      true,
      false,
      false,
    ]);
    expect(result.scenarios[0].differences).toBeNull();
  });

  it('reports negative differences against the reference', () => {
    const result = compareScenarios(
      [scenario('A', 20_000_000), scenario('B', 10_000_000)],
      'A'
    );

    expect(result.scenarios[1].differences).toEqual({
      target: { pesos: -10_000_000, percent: -50 },
      monthly: { pesos: -10_000_000, percent: -50 },
      weekly: { pesos: -2_500_000, percent: -50 },
      daily: { pesos: -500_000, percent: -50 },
      hourly: { pesos: -62_500, percent: -50 },
    });
  });

  it('subtracts unrounded values and rounds only the result', () => {
    // hourly: 1.000.000 / 140 = 7142,857… (shown 7.143) and
    // 1.200.000 / 140 = 8571,428… (shown 8.571). Subtracting the shown
    // values gives 1.428; the exact difference 1428,571… rounds to 1.429.
    const calendar = { weeksPerMonth: 4, daysPerWeek: 5, hoursPerDay: 7 };
    const result = compareScenarios(
      [
        scenario('A', 1_000_000, { calendar }),
        scenario('B', 1_200_000, { calendar }),
      ],
      'A'
    );

    const [reference, other] = result.scenarios;
    expect(reference.totals.hourly).toBe(7_143);
    expect(other.totals.hourly).toBe(8_571);
    expect(other.differences?.hourly).toEqual({ pesos: 1_429, percent: 20 });
  });

  it('rounds the percentage to two decimals', () => {
    const result = compareScenarios(
      [scenario('A', 1_000_000), scenario('B', 1_333_333)],
      'A'
    );

    expect(result.scenarios[1].differences?.target).toEqual({
      pesos: 333_333,
      percent: 33.33,
    });
  });

  it('compares the totals row only, not each stream', () => {
    const result = compareScenarios(
      [scenario('A', 10_000_000), scenario('B', 20_000_000)],
      'A'
    );

    const differenceKeys = Object.keys(result.scenarios[1].differences ?? {});
    expect(differenceKeys).toEqual([
      'target',
      'monthly',
      'weekly',
      'daily',
      'hourly',
    ]);
    expect(Object.keys(result.scenarios[1].streams[0])).toEqual([
      'name',
      'monthly',
      'weekly',
      'daily',
      'hourly',
    ]);
  });

  it('uses each stream own calendar and percentage in the stream rows', () => {
    const result = compareScenarios(
      [
        scenario('A', 10_000_000, {
          splitMode: 'percentage',
          streams: [
            {
              name: 'Consultoría',
              percentage: 70,
              calendar: { daysPerWeek: 3, hoursPerDay: 4 },
            },
            { name: 'Tienda', percentage: 30, calendar: null },
          ],
        }),
        scenario('B', 10_000_000),
      ],
      'A'
    );

    expect(result.scenarios[0].streams).toEqual([
      {
        name: 'Consultoría',
        monthly: 7_000_000,
        weekly: 1_750_000,
        daily: 583_333,
        hourly: 145_833,
      },
      {
        name: 'Tienda',
        monthly: 3_000_000,
        weekly: 750_000,
        daily: 150_000,
        hourly: 18_750,
      },
    ]);
  });

  it('throws when the reference is not among the scenarios', () => {
    expect(() =>
      compareScenarios([scenario('A', 1), scenario('B', 2)], 'Z')
    ).toThrow('Reference scenario Z is not in the list');
  });
});
