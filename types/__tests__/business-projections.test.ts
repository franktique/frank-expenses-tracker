import {
  ScenarioInputSchema,
  type ScenarioInput,
} from '../business-projections';

const valid = (): ScenarioInput => ({
  name: 'Meta agresiva',
  targetAmount: 20_000_000,
  calendar: { weeksPerMonth: 4, daysPerWeek: 5, hoursPerDay: 8 },
  splitMode: 'percentage',
  streams: [
    {
      name: 'Consultoría',
      percentage: 70,
      calendar: { daysPerWeek: 3, hoursPerDay: 4 },
    },
    { name: 'Tienda online', percentage: 30, calendar: null },
  ],
});

describe('ScenarioInputSchema', () => {
  it('accepts a valid scenario and returns it unchanged', () => {
    const result = ScenarioInputSchema.safeParse(valid());
    expect(result.success).toBe(true);
    expect(result.success && result.data).toEqual(valid());
  });

  it('reports business-rule violations with path and code', () => {
    const result = ScenarioInputSchema.safeParse({
      ...valid(),
      calendar: { weeksPerMonth: 6, daysPerWeek: 5, hoursPerDay: 8 },
    });
    expect(result.success).toBe(false);
    expect(
      !result.success &&
        result.error.issues.map((i) => ({
          path: i.path.join('.'),
          message: i.message,
          code: (i as { params?: { code?: string } }).params?.code,
        }))
    ).toEqual([
      {
        path: 'calendar.weeksPerMonth',
        message: 'Debe estar entre 1 y 5',
        code: 'RANGE',
      },
    ]);
  });

  it('rejects strings where numbers are expected', () => {
    const result = ScenarioInputSchema.safeParse({
      ...valid(),
      targetAmount: '20000000',
    });
    expect(result.success).toBe(false);
  });

  it('rejects a partial stream calendar', () => {
    const result = ScenarioInputSchema.safeParse({
      ...valid(),
      streams: [{ name: 'A', percentage: 100, calendar: { daysPerWeek: 3 } }],
    });
    expect(result.success).toBe(false);
  });

  it('rejects unknown properties such as weeksPerMonth in a stream calendar', () => {
    const input = valid();
    const result = ScenarioInputSchema.safeParse({
      ...input,
      streams: [
        {
          name: 'A',
          percentage: 100,
          calendar: { daysPerWeek: 3, hoursPerDay: 4, weeksPerMonth: 4 },
        },
      ],
    });
    expect(result.success).toBe(false);
  });
});
