import { BUSINESS_PROJECTION_LIMITS } from '@/types/business-projections';
import type { ScenarioInput } from '@/types/business-projections';
import { toHundredths } from '../number-format';
import {
  validateDraft,
  validateScenarioInput,
  validateScenarioName,
  type DraftValues,
} from '../validate';

const draft = (over: Partial<DraftValues> = {}): DraftValues => ({
  name: 'Meta conservadora',
  target: '10.000.000',
  weeksPerMonth: '4',
  daysPerWeek: '5',
  hoursPerDay: '8',
  splitMode: 'equal',
  streams: [{ name: 'Flujo 1', percentage: '', calendar: null }],
  touched: {},
  ...over,
});

const pctStreams = (...percentages: string[]) =>
  percentages.map((percentage, i) => ({
    name: `Flujo ${i + 1}`,
    percentage,
    calendar: null,
  }));

const pctDraft = (...percentages: string[]) =>
  draft({ splitMode: 'percentage', streams: pctStreams(...percentages) });

describe('validateDraft: valid draft', () => {
  it('can be saved with no errors, warnings or blockers', () => {
    expect(validateDraft(draft())).toEqual({
      fieldErrors: {},
      warnings: [],
      blockingReasons: [],
      splitNotice: null,
      canSave: true,
    });
  });
});

describe('validateDraft: target', () => {
  it('blocks save without a field error while empty and untouched', () => {
    const result = validateDraft(draft({ target: '' }));
    expect(result.fieldErrors).toEqual({});
    expect(result.blockingReasons).toEqual([
      { code: 'TARGET_REQUIRED', path: 'target', message: 'Ingresa la meta' },
    ]);
    expect(result.canSave).toBe(false);
  });

  it('shows TARGET_REQUIRED once touched', () => {
    const result = validateDraft(
      draft({ target: '', touched: { target: true } })
    );
    expect(result.fieldErrors).toEqual({
      target: { code: 'TARGET_REQUIRED', message: 'Ingresa la meta' },
    });
    expect(result.canSave).toBe(false);
  });

  it('reveals every required field when revealAll is set', () => {
    const result = validateDraft(draft({ target: '', name: '' }), {
      revealAll: true,
    });
    expect(Object.keys(result.fieldErrors).sort()).toEqual(['name', 'target']);
  });

  it('reports TARGET_FORMAT', () => {
    expect(validateDraft(draft({ target: '1.5' })).fieldErrors).toEqual({
      target: {
        code: 'TARGET_FORMAT',
        message: 'Escribe la meta en pesos, sin centavos (ej. 10.000.000)',
      },
    });
  });

  it('reports TARGET_RANGE', () => {
    expect(validateDraft(draft({ target: '0' })).fieldErrors).toEqual({
      target: {
        code: 'TARGET_RANGE',
        message: 'La meta debe ser mayor que 0 y como máximo 1.000.000.000.000',
      },
    });
  });

  it('accepts the inclusive limits', () => {
    expect(validateDraft(draft({ target: '1' })).canSave).toBe(true);
    expect(validateDraft(draft({ target: '1.000.000.000.000' })).canSave).toBe(
      true
    );
  });
});

describe('validateDraft: calendar', () => {
  it.each([
    ['weeksPerMonth', 'calendar.weeksPerMonth', '1', '5', 1, 5],
    ['daysPerWeek', 'calendar.daysPerWeek', '1', '7', 1, 7],
    ['hoursPerDay', 'calendar.hoursPerDay', '1', '24', 1, 24],
  ] as const)(
    '%s accepts both inclusive limits and rejects outside them',
    (field, path, low, high, min, max) => {
      expect(validateDraft(draft({ [field]: low })).canSave).toBe(true);
      expect(validateDraft(draft({ [field]: high })).canSave).toBe(true);
      const message = `Debe estar entre ${min} y ${max}`;
      expect(validateDraft(draft({ [field]: '0,99' })).fieldErrors).toEqual({
        [path]: { code: 'RANGE', message },
      });
      expect(
        validateDraft(draft({ [field]: `${max},01` })).fieldErrors
      ).toEqual({ [path]: { code: 'RANGE', message } });
    }
  );

  it('accepts two decimals with comma or dot', () => {
    expect(validateDraft(draft({ daysPerWeek: '4,33' })).canSave).toBe(true);
    expect(validateDraft(draft({ daysPerWeek: '4.33' })).canSave).toBe(true);
  });

  it('rejects a third decimal instead of rounding', () => {
    expect(validateDraft(draft({ daysPerWeek: '4,333' })).fieldErrors).toEqual({
      'calendar.daysPerWeek': {
        code: 'TOO_MANY_DECIMALS',
        message: 'Usa máximo dos decimales',
      },
    });
  });

  it.each(['', 'abc'])('rejects %p with DECIMAL_FORMAT', (value) => {
    expect(validateDraft(draft({ hoursPerDay: value })).fieldErrors).toEqual({
      'calendar.hoursPerDay': {
        code: 'DECIMAL_FORMAT',
        message: 'Escribe un número, por ejemplo 4,5',
      },
    });
  });
});

describe('validateDraft: names', () => {
  it('requires a scenario name only once touched, but always blocks', () => {
    const untouched = validateDraft(draft({ name: '  ' }));
    expect(untouched.fieldErrors).toEqual({});
    expect(untouched.canSave).toBe(false);
    expect(untouched.blockingReasons).toEqual([
      { code: 'NAME_REQUIRED', path: 'name', message: 'Escribe un nombre' },
    ]);
    expect(
      validateDraft(draft({ name: '', touched: { name: true } })).fieldErrors
    ).toEqual({
      name: { code: 'NAME_REQUIRED', message: 'Escribe un nombre' },
    });
  });

  it('limits the scenario name to 100 graphemes after trimming', () => {
    expect(
      validateDraft(draft({ name: `  ${'a'.repeat(100)} ` })).canSave
    ).toBe(true);
    expect(validateDraft(draft({ name: '😀'.repeat(100) })).canSave).toBe(true);
    expect(validateDraft(draft({ name: 'a'.repeat(101) })).fieldErrors).toEqual(
      {
        name: { code: 'NAME_TOO_LONG', message: 'Máximo 100 caracteres' },
      }
    );
  });

  it('limits a stream name to 1–60 graphemes after trimming', () => {
    const named = (name: string) =>
      draft({ streams: [{ name, percentage: '', calendar: null }] });
    expect(validateDraft(named('a'.repeat(60))).canSave).toBe(true);
    expect(validateDraft(named('a'.repeat(61))).fieldErrors).toEqual({
      'streams.0.name': {
        code: 'NAME_TOO_LONG',
        message: 'Máximo 60 caracteres',
      },
    });
    expect(validateDraft(named('   ')).fieldErrors).toEqual({
      'streams.0.name': { code: 'NAME_REQUIRED', message: 'Escribe un nombre' },
    });
  });
});

describe('validateDraft: stream count', () => {
  const many = (n: number) =>
    Array.from({ length: n }, (_, i) => ({
      name: `Flujo ${i + 1}`,
      percentage: '',
      calendar: null,
    }));

  it('accepts 1 and 20 streams', () => {
    expect(validateDraft(draft({ streams: many(1) })).canSave).toBe(true);
    expect(validateDraft(draft({ streams: many(20) })).canSave).toBe(true);
  });

  it('rejects 21 streams with STREAMS_MAX', () => {
    const result = validateDraft(draft({ streams: many(21) }));
    expect(result.fieldErrors).toEqual({
      streams: { code: 'STREAMS_MAX', message: 'Máximo 20 flujos' },
    });
    expect(result.canSave).toBe(false);
  });

  it('rejects an empty list with STREAMS_MIN', () => {
    const result = validateDraft(draft({ streams: [] }));
    expect(result.fieldErrors).toEqual({
      streams: { code: 'STREAMS_MIN', message: 'Agrega al menos un flujo' },
    });
    expect(result.canSave).toBe(false);
  });
});

describe('validateDraft: percentages', () => {
  it('accepts 0 and 100 inclusive', () => {
    expect(validateDraft(pctDraft('100', '0')).canSave).toBe(true);
  });

  it('rejects above 100 with RANGE', () => {
    expect(validateDraft(pctDraft('100,01')).fieldErrors).toEqual({
      'streams.0.percentage': {
        code: 'RANGE',
        message: 'Debe estar entre 0 y 100',
      },
    });
  });

  it('requires a value in percentage mode', () => {
    expect(validateDraft(pctDraft('100', '')).fieldErrors).toEqual({
      'streams.1.percentage': {
        code: 'PERCENT_REQUIRED',
        message: 'Ingresa el porcentaje',
      },
    });
  });

  it('rejects a third decimal', () => {
    expect(validateDraft(pctDraft('33,333')).fieldErrors).toEqual({
      'streams.0.percentage': {
        code: 'TOO_MANY_DECIMALS',
        message: 'Usa máximo dos decimales',
      },
    });
  });

  it('ignores percentage text in equal mode', () => {
    const result = validateDraft(
      draft({
        streams: [{ name: 'Flujo 1', percentage: 'basura', calendar: null }],
      })
    );
    expect(result.canSave).toBe(true);
    expect(result.fieldErrors).toEqual({});
  });
});

describe('validateDraft: split total', () => {
  it('reports what is missing and blocks save', () => {
    const result = validateDraft(pctDraft('70', '20'));
    expect(result.splitNotice).toBe('Reparto incompleto: falta 10 %');
    expect(result.fieldErrors).toEqual({});
    expect(result.blockingReasons).toEqual([
      {
        code: 'SPLIT_INCOMPLETE',
        path: 'split',
        message: 'Reparto incompleto: falta 10 %',
      },
    ]);
    expect(result.canSave).toBe(false);
  });

  it('reports what is left over', () => {
    const result = validateDraft(pctDraft('70', '40'));
    expect(result.splitNotice).toBe('Reparto incompleto: sobra 10 %');
    expect(result.canSave).toBe(false);
  });

  it.each([
    [['33,33', '33,33', '33,33'], true, null],
    [['33,33', '33,33', '33,35'], true, null],
    [['33,33', '33,33', '33,34'], true, null],
    [['33,33', '33,33', '33,36'], false, 'Reparto incompleto: sobra 0,02 %'],
    [['33,33', '33,33', '33,32'], false, 'Reparto incompleto: falta 0,02 %'],
  ])('tolerates 100 ± 0,01 %%: %j', (values, canSave, notice) => {
    const result = validateDraft(pctDraft(...values));
    expect(result.canSave).toBe(canSave);
    expect(result.splitNotice).toBe(notice);
  });

  it('has no split notice while a percentage is invalid', () => {
    expect(validateDraft(pctDraft('70', 'x')).splitNotice).toBeNull();
  });

  it('never reports an incomplete split in equal mode', () => {
    const result = validateDraft(
      draft({
        streams: [
          { name: 'A', percentage: '', calendar: null },
          { name: 'B', percentage: '', calendar: null },
        ],
      })
    );
    expect(result.splitNotice).toBeNull();
  });
});

describe('validateDraft: warnings never block', () => {
  it('warns about duplicate stream names on every affected stream', () => {
    const result = validateDraft(
      draft({
        streams: [
          { name: 'Ventas', percentage: '', calendar: null },
          { name: ' ventas ', percentage: '', calendar: null },
        ],
      })
    );
    expect(result.warnings).toEqual([
      {
        code: 'DUPLICATE_STREAM_NAME',
        path: 'streams.0.name',
        message: 'Ya hay otro flujo con este nombre',
      },
      {
        code: 'DUPLICATE_STREAM_NAME',
        path: 'streams.1.name',
        message: 'Ya hay otro flujo con este nombre',
      },
    ]);
    expect(result.canSave).toBe(true);
  });

  it('warns about a 0 % stream', () => {
    const result = validateDraft(pctDraft('100', '0'));
    expect(result.warnings).toEqual([
      {
        code: 'ZERO_PERCENT_STREAM',
        path: 'streams.1.percentage',
        message: 'Este flujo tiene 0 %',
      },
    ]);
    expect(result.canSave).toBe(true);
  });
});

describe('validateDraft: stream own calendar', () => {
  const withCalendar = (daysPerWeek: string, hoursPerDay: string) =>
    draft({
      streams: [
        {
          name: 'Flujo 1',
          percentage: '',
          calendar: { daysPerWeek, hoursPerDay },
        },
      ],
    });

  it('accepts both values inside range', () => {
    expect(validateDraft(withCalendar('3', '4')).canSave).toBe(true);
  });

  it('rejects a partial calendar', () => {
    const result = validateDraft(withCalendar('3', ''));
    expect(result.fieldErrors).toEqual({
      'streams.0.calendar.hoursPerDay': {
        code: 'DECIMAL_FORMAT',
        message: 'Escribe un número, por ejemplo 4,5',
      },
    });
    expect(result.canSave).toBe(false);
  });

  it('applies the same ranges as the shared calendar', () => {
    expect(validateDraft(withCalendar('8', '4')).fieldErrors).toEqual({
      'streams.0.calendar.daysPerWeek': {
        code: 'RANGE',
        message: 'Debe estar entre 1 y 7',
      },
    });
    expect(validateDraft(withCalendar('3', '25')).fieldErrors).toEqual({
      'streams.0.calendar.hoursPerDay': {
        code: 'RANGE',
        message: 'Debe estar entre 1 y 24',
      },
    });
  });
});

describe('toHundredths (server numbers)', () => {
  it.each([
    [0.29, 29],
    [4.33, 433],
    [33.33, 3333],
    [5, 500],
    [0, 0],
    [-0, 0],
  ])('converts %p to %i without x * 100', (value, expected) => {
    expect(toHundredths(value)).toEqual({ ok: true, value: expected });
  });

  it('rejects a third decimal', () => {
    expect(toHundredths(4.335)).toEqual({
      ok: false,
      code: 'TOO_MANY_DECIMALS',
    });
  });

  it.each([1e-7, 1e21, NaN, Infinity, -Infinity, -1])(
    'rejects %p with DECIMAL_FORMAT',
    (value) => {
      expect(toHundredths(value)).toEqual({
        ok: false,
        code: 'DECIMAL_FORMAT',
      });
    }
  );
});

describe('validateScenarioInput (server side)', () => {
  const input = (over: Partial<ScenarioInput> = {}): ScenarioInput => ({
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
    ...over,
  });

  it('accepts a valid scenario', () => {
    expect(validateScenarioInput(input())).toEqual([]);
  });

  it('accepts duplicate names and 0 % streams', () => {
    expect(
      validateScenarioInput(
        input({
          streams: [
            { name: 'A', percentage: 100, calendar: null },
            { name: 'a', percentage: 0, calendar: null },
          ],
        })
      )
    ).toEqual([]);
  });

  it('accepts -0 as a percentage', () => {
    expect(
      validateScenarioInput(
        input({
          streams: [
            { name: 'A', percentage: 100, calendar: null },
            { name: 'B', percentage: -0, calendar: null },
          ],
        })
      )
    ).toEqual([]);
  });

  it.each(['weeksPerMonth', 'daysPerWeek', 'hoursPerDay'] as const)(
    'rejects -0 in %s with RANGE',
    (field) => {
      const issues = validateScenarioInput(
        input({ calendar: { ...input().calendar, [field]: -0 } })
      );
      expect(issues.map((i) => [i.path, i.code])).toEqual([
        [`calendar.${field}`, 'RANGE'],
      ]);
    }
  );

  it('accepts 0.29, 4.33 and 33.33 as decimals', () => {
    expect(
      validateScenarioInput(
        input({
          calendar: {
            weeksPerMonth: 4.33,
            daysPerWeek: 5.29,
            hoursPerDay: 8.33,
          },
        })
      )
    ).toEqual([]);
  });

  it('rejects 4.335 with TOO_MANY_DECIMALS', () => {
    const issues = validateScenarioInput(
      input({
        calendar: { weeksPerMonth: 4.335, daysPerWeek: 5, hoursPerDay: 8 },
      })
    );
    expect(issues).toEqual([
      {
        path: 'calendar.weeksPerMonth',
        code: 'TOO_MANY_DECIMALS',
        message: 'Usa máximo dos decimales',
      },
    ]);
  });

  it.each([1e-7, 1e21, NaN, Infinity])('rejects %p as a day count', (value) => {
    const issues = validateScenarioInput(
      input({
        calendar: { weeksPerMonth: 4, daysPerWeek: value, hoursPerDay: 8 },
      })
    );
    expect(issues.map((i) => [i.path, i.code])).toEqual([
      ['calendar.daysPerWeek', 'DECIMAL_FORMAT'],
    ]);
  });

  it.each([
    [1, true],
    [BUSINESS_PROJECTION_LIMITS.TARGET_MAX, true],
    [0, false],
    [BUSINESS_PROJECTION_LIMITS.TARGET_MAX + 1, false],
    [1_000_000_000_000.01, false],
    [10_000_000.5, false],
    [1.234, false],
    [NaN, false],
    [-5, false],
  ])('target %p accepted: %p', (targetAmount, accepted) => {
    expect(validateScenarioInput(input({ targetAmount })).length === 0).toBe(
      accepted
    );
  });

  it('never reads a fractional target as thousands (1.234 is not 1234)', () => {
    expect(
      validateScenarioInput(input({ targetAmount: 1.234 })).map((i) => i.code)
    ).toEqual(['TARGET_FORMAT']);
  });

  it('maps target codes to targetAmount', () => {
    expect(
      validateScenarioInput(input({ targetAmount: 0 })).map((i) => [
        i.path,
        i.code,
      ])
    ).toEqual([['targetAmount', 'TARGET_RANGE']]);
  });

  it('requires null percentages in equal mode', () => {
    const issues = validateScenarioInput(
      input({
        splitMode: 'equal',
        streams: [{ name: 'A', percentage: 50, calendar: null }],
      })
    );
    expect(issues).toEqual([
      {
        path: 'streams.0.percentage',
        code: 'PERCENT_NOT_ALLOWED',
        message: 'Con reparto equitativo el porcentaje debe estar vacío',
      },
    ]);
  });

  it('requires percentages in percentage mode', () => {
    const issues = validateScenarioInput(
      input({
        streams: [
          { name: 'A', percentage: 100, calendar: null },
          { name: 'B', percentage: null, calendar: null },
        ],
      })
    );
    expect(issues.map((i) => [i.path, i.code])).toEqual([
      ['streams.1.percentage', 'PERCENT_REQUIRED'],
    ]);
  });

  it('rejects an incomplete split', () => {
    const issues = validateScenarioInput(
      input({
        streams: [
          { name: 'A', percentage: 70, calendar: null },
          { name: 'B', percentage: 20, calendar: null },
        ],
      })
    );
    expect(issues).toEqual([
      {
        path: 'split',
        code: 'SPLIT_INCOMPLETE',
        message: 'Reparto incompleto: falta 10 %',
      },
    ]);
  });

  it('rejects empty and too long names and 0 / 21 streams', () => {
    expect(
      validateScenarioInput(input({ name: '   ' })).map((i) => [i.path, i.code])
    ).toEqual([['name', 'NAME_REQUIRED']]);
    expect(
      validateScenarioInput(input({ streams: [] })).map((i) => [i.path, i.code])
    ).toEqual([['streams', 'STREAMS_MIN']]);
    const tooMany = Array.from({ length: 21 }, (_, i) => ({
      name: `F${i}`,
      percentage: null,
      calendar: null,
    }));
    expect(
      validateScenarioInput(
        input({ splitMode: 'equal', streams: tooMany })
      ).map((i) => [i.path, i.code])
    ).toEqual([['streams', 'STREAMS_MAX']]);
  });
});

describe('validateScenarioName', () => {
  it('accepts a normal name', () => {
    expect(validateScenarioName('  Plan base ')).toBeNull();
  });

  it('requires a name', () => {
    expect(validateScenarioName('   ')).toBe('Escribe un nombre');
  });

  it('rejects names over the limit', () => {
    expect(validateScenarioName('a'.repeat(101))).toBe('Máximo 100 caracteres');
    expect(validateScenarioName('a'.repeat(100))).toBeNull();
  });
});
