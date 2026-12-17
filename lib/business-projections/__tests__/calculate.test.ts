import type { Breakdown } from '@/types/business-projections';
import {
  computeBreakdown,
  scenarioToBreakdownInput,
  type BreakdownInput,
} from '../calculate';

// Calendar values and percentages are expressed in hundredths (4 → 400).
const input = (over: Partial<BreakdownInput> = {}): BreakdownInput => ({
  targetAmount: 10_000_000,
  calendar: { weeksPerMonth: 400, daysPerWeek: 500, hoursPerDay: 800 },
  splitMode: 'equal',
  streams: [{ percentage: null, calendar: null }],
  ...over,
});

const amounts = (
  monthly: number | null,
  weekly: number | null,
  daily: number | null,
  hourly: number | null
) => ({ monthly, weekly, daily, hourly });

const NONE = amounts(null, null, null, null);

describe('computeBreakdown: totals', () => {
  it('splits 10.000.000 over 4 weeks x 5 days x 8 hours', () => {
    const result = computeBreakdown(input());
    expect(result.totals).toEqual(
      amounts(10_000_000, 2_500_000, 500_000, 62_500)
    );
  });

  it('rounds daily and hourly when days change to 6', () => {
    const result = computeBreakdown(
      input({
        calendar: { weeksPerMonth: 400, daysPerWeek: 600, hoursPerDay: 800 },
      })
    );
    // 2.500.000 / 6 = 416.666,67 ; / 8 = 52.083,33
    expect(result.totals).toEqual(
      amounts(10_000_000, 2_500_000, 416_667, 52_083)
    );
  });

  it('rounds .5 up', () => {
    const result = computeBreakdown(
      input({
        targetAmount: 3,
        calendar: { weeksPerMonth: 100, daysPerWeek: 100, hoursPerDay: 200 },
      })
    );
    expect(result.totals).toEqual(amounts(3, 3, 3, 2));
  });

  it('is exact at the maximum target', () => {
    const result = computeBreakdown(
      input({
        targetAmount: 1_000_000_000_000,
        calendar: { weeksPerMonth: 300, daysPerWeek: 500, hoursPerDay: 800 },
      })
    );
    // /3 = 333.333.333.333,33 ; /15 = 66.666.666.666,67 ; /120 = 8.333.333.333,33
    expect(result.totals).toEqual(
      amounts(1_000_000_000_000, 333_333_333_333, 66_666_666_667, 8_333_333_333)
    );
  });

  it('works with decimal calendars (4,33 weeks)', () => {
    const result = computeBreakdown(
      input({
        targetAmount: 433,
        calendar: { weeksPerMonth: 433, daysPerWeek: 100, hoursPerDay: 100 },
      })
    );
    expect(result.totals).toEqual(amounts(433, 100, 100, 100));
  });
});

describe('computeBreakdown: equal split', () => {
  it('gives two equal streams half each', () => {
    const result = computeBreakdown(
      input({
        streams: [
          { percentage: null, calendar: null },
          { percentage: null, calendar: null },
        ],
      })
    );
    expect(result.streams).toEqual([
      amounts(5_000_000, 1_250_000, 250_000, 31_250),
      amounts(5_000_000, 1_250_000, 250_000, 31_250),
    ]);
    expect(result.totals).toEqual(
      amounts(10_000_000, 2_500_000, 500_000, 62_500)
    );
    expect(result.split).toEqual({
      complete: true,
      totalPercentage: 100,
      gap: 0,
    });
  });

  it('gives a single stream the whole target', () => {
    const result = computeBreakdown(input());
    expect(result.streams).toEqual([result.totals]);
  });

  it('rounds each stream share on its own (5 / 2 = 2,5 → 3)', () => {
    const result = computeBreakdown(
      input({
        targetAmount: 5,
        calendar: { weeksPerMonth: 100, daysPerWeek: 100, hoursPerDay: 100 },
        streams: [
          { percentage: null, calendar: null },
          { percentage: null, calendar: null },
        ],
      })
    );
    expect(result.streams[0]).toEqual(amounts(3, 3, 3, 3));
  });
});

describe('computeBreakdown: percentage split with own calendar', () => {
  const split7030 = input({
    targetAmount: 20_000_000,
    splitMode: 'percentage',
    streams: [
      { percentage: 7000, calendar: { daysPerWeek: 300, hoursPerDay: 400 } },
      { percentage: 3000, calendar: null },
    ],
  });

  it('uses the stream calendar only for that stream', () => {
    const result = computeBreakdown(split7030);
    expect(result.streams).toEqual([
      amounts(14_000_000, 3_500_000, 1_166_667, 291_667),
      amounts(6_000_000, 1_500_000, 300_000, 37_500),
    ]);
  });

  it('always computes the totals row from the shared calendar', () => {
    expect(computeBreakdown(split7030).totals).toEqual(
      amounts(20_000_000, 5_000_000, 1_000_000, 125_000)
    );
  });

  it('reports a complete split', () => {
    expect(computeBreakdown(split7030).split).toEqual({
      complete: true,
      totalPercentage: 100,
      gap: 0,
    });
  });

  it('keeps stream amounts and reports the gap when incomplete', () => {
    const result = computeBreakdown({
      ...split7030,
      streams: [
        { percentage: 7000, calendar: { daysPerWeek: 300, hoursPerDay: 400 } },
        { percentage: 2000, calendar: null },
      ],
    });
    expect(result.streams).toEqual([
      amounts(14_000_000, 3_500_000, 1_166_667, 291_667),
      amounts(4_000_000, 1_000_000, 200_000, 25_000),
    ]);
    expect(result.split).toEqual({
      complete: false,
      totalPercentage: 90,
      gap: 10,
    });
  });

  it('reports a negative gap when the percentages exceed 100', () => {
    const result = computeBreakdown({
      ...split7030,
      streams: [
        { percentage: 7000, calendar: null },
        { percentage: 4000, calendar: null },
      ],
    });
    expect(result.split).toEqual({
      complete: false,
      totalPercentage: 110,
      gap: -10,
    });
  });

  it('treats 99,99 % and 100,01 % as complete', () => {
    const base = { ...split7030 };
    expect(
      computeBreakdown({
        ...base,
        streams: [
          { percentage: 3333, calendar: null },
          { percentage: 3333, calendar: null },
          { percentage: 3333, calendar: null },
        ],
      }).split
    ).toEqual({ complete: true, totalPercentage: 99.99, gap: 0.01 });
  });
});

describe('computeBreakdown: values that cannot be derived', () => {
  it('returns null everywhere without a target', () => {
    const result: Breakdown = computeBreakdown(
      input({
        targetAmount: null,
        streams: [
          { percentage: null, calendar: null },
          { percentage: null, calendar: null },
        ],
      })
    );
    expect(result.totals).toEqual(NONE);
    expect(result.streams).toEqual([NONE, NONE]);
    expect(result.split).toEqual({
      complete: true,
      totalPercentage: 100,
      gap: 0,
    });
  });

  it.each([0, 1_000_000_000_001, 1.5])(
    'treats target %p as not derivable',
    (targetAmount) => {
      expect(computeBreakdown(input({ targetAmount })).totals).toEqual(NONE);
    }
  );

  it('nulls only that stream when its percentage is invalid', () => {
    const result = computeBreakdown(
      input({
        splitMode: 'percentage',
        streams: [
          { percentage: null, calendar: null },
          { percentage: 3000, calendar: null },
        ],
      })
    );
    expect(result.streams).toEqual([
      NONE,
      amounts(3_000_000, 750_000, 150_000, 18_750),
    ]);
    expect(result.split).toEqual({
      complete: false,
      totalPercentage: null,
      gap: null,
    });
  });

  it('treats a percentage above 100 as invalid', () => {
    const result = computeBreakdown(
      input({
        splitMode: 'percentage',
        streams: [{ percentage: 10_001, calendar: null }],
      })
    );
    expect(result.streams).toEqual([NONE]);
  });

  it('nulls weekly, daily and hourly when weeks are invalid', () => {
    const result = computeBreakdown(
      input({
        calendar: { weeksPerMonth: null, daysPerWeek: 500, hoursPerDay: 800 },
      })
    );
    expect(result.totals).toEqual(amounts(10_000_000, null, null, null));
    expect(result.streams).toEqual([amounts(10_000_000, null, null, null)]);
  });

  it('treats weeks outside 1–5 as invalid', () => {
    const result = computeBreakdown(
      input({
        calendar: { weeksPerMonth: 600, daysPerWeek: 500, hoursPerDay: 800 },
      })
    );
    expect(result.totals).toEqual(amounts(10_000_000, null, null, null));
  });

  it('nulls daily and hourly of streams without own calendar when days are invalid', () => {
    const result = computeBreakdown(
      input({
        calendar: { weeksPerMonth: 400, daysPerWeek: null, hoursPerDay: 800 },
        streams: [
          { percentage: null, calendar: null },
          {
            percentage: null,
            calendar: { daysPerWeek: 300, hoursPerDay: 400 },
          },
        ],
      })
    );
    expect(result.totals).toEqual(amounts(10_000_000, 2_500_000, null, null));
    expect(result.streams).toEqual([
      amounts(5_000_000, 1_250_000, null, null),
      amounts(5_000_000, 1_250_000, 416_667, 104_167),
    ]);
  });

  it('nulls only hourly when shared hours are invalid', () => {
    const result = computeBreakdown(
      input({
        calendar: { weeksPerMonth: 400, daysPerWeek: 500, hoursPerDay: null },
      })
    );
    expect(result.totals).toEqual(
      amounts(10_000_000, 2_500_000, 500_000, null)
    );
  });

  it('nulls daily and hourly of a stream whose own days are invalid', () => {
    const result = computeBreakdown(
      input({
        streams: [
          {
            percentage: null,
            calendar: { daysPerWeek: null, hoursPerDay: 400 },
          },
        ],
      })
    );
    expect(result.streams).toEqual([
      amounts(10_000_000, 2_500_000, null, null),
    ]);
    expect(result.totals).toEqual(
      amounts(10_000_000, 2_500_000, 500_000, 62_500)
    );
  });

  it('nulls only hourly of a stream whose own hours are invalid', () => {
    const result = computeBreakdown(
      input({
        streams: [
          {
            percentage: null,
            calendar: { daysPerWeek: 300, hoursPerDay: null },
          },
        ],
      })
    );
    expect(result.streams).toEqual([
      amounts(10_000_000, 2_500_000, 833_333, null),
    ]);
  });

  it('does not fall back to the shared calendar when the own one is invalid', () => {
    const result = computeBreakdown(
      input({
        streams: [
          {
            percentage: null,
            calendar: { daysPerWeek: 800, hoursPerDay: 400 },
          },
        ],
      })
    );
    expect(result.streams).toEqual([
      amounts(10_000_000, 2_500_000, null, null),
    ]);
  });
});

describe('scenarioToBreakdownInput', () => {
  it('converts a stored scenario into hundredths', () => {
    expect(
      scenarioToBreakdownInput({
        name: 'x',
        targetAmount: 20_000_000,
        calendar: { weeksPerMonth: 4.33, daysPerWeek: 5, hoursPerDay: 7.5 },
        splitMode: 'percentage',
        streams: [
          {
            name: 'A',
            percentage: 70,
            calendar: { daysPerWeek: 3, hoursPerDay: 4 },
          },
          { name: 'B', percentage: 30, calendar: null },
        ],
      })
    ).toEqual({
      targetAmount: 20_000_000,
      calendar: { weeksPerMonth: 433, daysPerWeek: 500, hoursPerDay: 750 },
      splitMode: 'percentage',
      streams: [
        { percentage: 7000, calendar: { daysPerWeek: 300, hoursPerDay: 400 } },
        { percentage: 3000, calendar: null },
      ],
    });
  });

  it('maps unconvertible numbers to null', () => {
    const result = scenarioToBreakdownInput({
      name: 'x',
      targetAmount: 1.5,
      calendar: { weeksPerMonth: NaN, daysPerWeek: 5.123, hoursPerDay: 8 },
      splitMode: 'equal',
      streams: [{ name: 'A', percentage: null, calendar: null }],
    });
    expect(result.targetAmount).toBeNull();
    expect(result.calendar).toEqual({
      weeksPerMonth: null,
      daysPerWeek: null,
      hoursPerDay: 800,
    });
  });
});
