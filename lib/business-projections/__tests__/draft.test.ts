import {
  blurTarget,
  draftFromScenario,
  setName,
  createInitialDraft,
  isDirty,
  setCalendarField,
  setTarget,
  toBreakdownInput,
  toScenarioInput,
} from '../draft';

describe('createInitialDraft', () => {
  it('starts empty with the default calendar and one stream', () => {
    expect(createInitialDraft()).toEqual({
      name: '',
      target: '',
      weeksPerMonth: '4',
      daysPerWeek: '5',
      hoursPerDay: '8',
      splitMode: 'equal',
      streams: [{ name: 'Flujo 1', percentage: '', calendar: null }],
      touched: {},
      revision: null,
    });
  });
});

describe('field setters', () => {
  it('keeps the raw text as typed and marks the target as touched', () => {
    const draft = setTarget(createInitialDraft(), '10,000,000');
    expect(draft.target).toBe('10,000,000');
    expect(draft.touched).toEqual({ target: true });
  });

  it('keeps calendar text as typed without touching other fields', () => {
    const initial = createInitialDraft();
    const draft = setCalendarField(initial, 'daysPerWeek', '4,5');
    expect(draft).toEqual({ ...initial, daysPerWeek: '4,5' });
  });

  it('reformats a valid target on blur and marks it touched', () => {
    const draft = blurTarget(setTarget(createInitialDraft(), '10000000'));
    expect(draft.target).toBe('$ 10.000.000');
    expect(draft.touched).toEqual({ target: true });
  });

  it('leaves an invalid target as typed on blur', () => {
    const draft = blurTarget(setTarget(createInitialDraft(), '1.5'));
    expect(draft.target).toBe('1.5');
  });
});

describe('toBreakdownInput', () => {
  it('parses text into hundredths and null for unusable text', () => {
    let draft = setTarget(createInitialDraft(), '10.000.000');
    draft = setCalendarField(draft, 'daysPerWeek', '4,5');
    draft = setCalendarField(draft, 'hoursPerDay', 'abc');
    expect(toBreakdownInput(draft)).toEqual({
      targetAmount: 10_000_000,
      calendar: { weeksPerMonth: 400, daysPerWeek: 450, hoursPerDay: null },
      splitMode: 'equal',
      streams: [{ percentage: null, calendar: null }],
    });
  });

  it('is null for an empty target', () => {
    expect(toBreakdownInput(createInitialDraft()).targetAmount).toBeNull();
  });
});

describe('isDirty', () => {
  it('is false for the initial draft and ignores touched flags', () => {
    expect(isDirty(createInitialDraft())).toBe(false);
    expect(
      isDirty({ ...createInitialDraft(), touched: { target: true } })
    ).toBe(false);
  });

  it('is true after any field changes and false again when restored', () => {
    const changed = setTarget(createInitialDraft(), '1');
    expect(isDirty(changed)).toBe(true);
    expect(isDirty(setTarget(changed, ''))).toBe(false);
  });

  it('compares against a given baseline', () => {
    const baseline = setTarget(createInitialDraft(), '5');
    expect(isDirty(baseline, baseline)).toBe(false);
    expect(isDirty(createInitialDraft(), baseline)).toBe(true);
  });
});

describe('toScenarioInput', () => {
  it('is null while the draft cannot be saved', () => {
    const draft = setTarget(createInitialDraft(), '10.000.000');
    expect(toScenarioInput(draft)).toBeNull();
  });

  it('builds the API body once the draft can be saved', () => {
    let draft = setTarget(createInitialDraft(), '$ 10.000.000');
    draft = { ...draft, name: '  Mi meta  ' };
    draft = setCalendarField(draft, 'weeksPerMonth', '4,33');
    expect(toScenarioInput(draft)).toEqual({
      name: 'Mi meta',
      targetAmount: 10_000_000,
      calendar: { weeksPerMonth: 4.33, daysPerWeek: 5, hoursPerDay: 8 },
      splitMode: 'equal',
      streams: [{ name: 'Flujo 1', percentage: null, calendar: null }],
    });
  });
});

describe('draftFromScenario', () => {
  const scenario = {
    id: 'a',
    revision: 3,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-02T00:00:00.000Z',
    name: 'Plan base',
    targetAmount: 10_000_000,
    calendar: { weeksPerMonth: 4, daysPerWeek: 5, hoursPerDay: 7.5 },
    splitMode: 'percentage' as const,
    streams: [
      { name: 'Tienda', percentage: 33.33, calendar: null },
      {
        name: 'Clases',
        percentage: 66.67,
        calendar: { daysPerWeek: 2.5, hoursPerDay: 3 },
      },
    ],
  };

  it('formats every field as editor text and keeps the revision', () => {
    expect(draftFromScenario(scenario)).toEqual({
      name: 'Plan base',
      target: '$ 10.000.000',
      weeksPerMonth: '4',
      daysPerWeek: '5',
      hoursPerDay: '7,5',
      splitMode: 'percentage',
      streams: [
        { name: 'Tienda', percentage: '33,33', calendar: null },
        {
          name: 'Clases',
          percentage: '66,67',
          calendar: { daysPerWeek: '2,5', hoursPerDay: '3' },
        },
      ],
      touched: {},
      revision: 3,
    });
  });

  it('leaves percentages empty in equal mode', () => {
    const draft = draftFromScenario({
      ...scenario,
      splitMode: 'equal',
      streams: scenario.streams.map((stream) => ({
        ...stream,
        percentage: null,
      })),
    });
    expect(draft.streams.map((stream) => stream.percentage)).toEqual(['', '']);
  });

  it('round-trips into the same API body', () => {
    const { id, revision, createdAt, updatedAt, ...input } = scenario;
    expect([id, revision, createdAt, updatedAt]).toHaveLength(4);
    expect(toScenarioInput(draftFromScenario(scenario))).toEqual(input);
  });
});

describe('setName', () => {
  it('sets the name and marks it touched', () => {
    const draft = setName(createInitialDraft(), 'Plan');
    expect(draft.name).toBe('Plan');
    expect(draft.touched).toEqual({ name: true });
  });
});
