import {
  formatDecimal,
  formatPesos,
  parseDecimal,
  parseTarget,
  reformatDecimal,
  reformatTarget,
} from '../number-format';

describe('parseTarget', () => {
  it.each([
    ['10000000', 10_000_000],
    ['10.000.000', 10_000_000],
    ['$ 10.000.000', 10_000_000],
    ['$10.000.000', 10_000_000],
    ['1.500', 1500],
    ['7', 7],
    ['1.000.000.000.000', 1_000_000_000_000],
  ])('accepts %s', (text, value) => {
    expect(parseTarget(text)).toEqual({ ok: true, value });
  });

  it.each(['1.5', '10.000.00', '10,000,000', '10,5', 'abc', '-5', '1..000'])(
    'rejects %s with TARGET_FORMAT without reinterpreting it',
    (text) => {
      expect(parseTarget(text)).toEqual({ ok: false, code: 'TARGET_FORMAT' });
    }
  );

  it.each(['', '   ', '$'])('reports %p as TARGET_REQUIRED', (text) => {
    expect(parseTarget(text)).toEqual({ ok: false, code: 'TARGET_REQUIRED' });
  });

  it.each(['0', '1.000.000.000.001', '10000000000000'])(
    'rejects %s with TARGET_RANGE',
    (text) => {
      expect(parseTarget(text)).toEqual({ ok: false, code: 'TARGET_RANGE' });
    }
  );
});

describe('parseDecimal (result in hundredths)', () => {
  it.each([
    ['4,33', 433],
    ['4.33', 433],
    ['4,3', 430],
    ['5', 500],
    ['0,29', 29],
    ['33,33', 3333],
    ['100', 10_000],
    ['0', 0],
  ])('accepts %s as %i hundredths', (text, value) => {
    expect(parseDecimal(text)).toEqual({ ok: true, value });
  });

  it.each(['4,333', '4.333', '0,001', '4,330'])(
    'rejects %s with TOO_MANY_DECIMALS',
    (text) => {
      expect(parseDecimal(text)).toEqual({
        ok: false,
        code: 'TOO_MANY_DECIMALS',
      });
    }
  );

  it.each(['', ' ', 'a', '4,', ',5', '1,2,3', '1.000,50', '-1', '1e3', '4 5'])(
    'rejects %p with DECIMAL_FORMAT',
    (text) => {
      expect(parseDecimal(text)).toEqual({
        ok: false,
        code: 'DECIMAL_FORMAT',
      });
    }
  );
});

describe('formatPesos', () => {
  it.each([
    [2_500_000, '$ 2.500.000'],
    [62_500, '$ 62.500'],
    [999, '$ 999'],
    [1000, '$ 1.000'],
    [0, '$ 0'],
    [1_000_000_000_000, '$ 1.000.000.000.000'],
    [-1500, '-$ 1.500'],
  ])('formats %i as %s', (value, expected) => {
    expect(formatPesos(value)).toBe(expected);
  });
});

describe('formatDecimal (input in hundredths)', () => {
  it.each([
    [550, '5,5'],
    [433, '4,33'],
    [5000, '50'],
    [0, '0'],
    [29, '0,29'],
    [123_456, '1.234,56'],
  ])('formats %i hundredths as %s', (value, expected) => {
    expect(formatDecimal(value)).toBe(expected);
  });
});

describe('reformat on blur', () => {
  it('reformats a valid target', () => {
    expect(reformatTarget('10000000')).toBe('$ 10.000.000');
  });

  it('leaves an invalid target as typed', () => {
    expect(reformatTarget('10,5')).toBe('10,5');
    expect(reformatTarget('')).toBe('');
  });

  it('reformats a valid decimal', () => {
    expect(reformatDecimal('4.33')).toBe('4,33');
    expect(reformatDecimal('5,50')).toBe('5,5');
  });

  it('leaves an invalid decimal as typed', () => {
    expect(reformatDecimal('4,333')).toBe('4,333');
    expect(reformatDecimal('abc')).toBe('abc');
  });
});
