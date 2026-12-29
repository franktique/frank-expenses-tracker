import {
  averagePesos,
  centsToPesos,
  divideRoundHalfUp,
  formatCompactPesos,
  formatPesos,
  formatShare,
} from '@/lib/weekday-expenses/money';

const NBSP = '\u00a0';

describe('divideRoundHalfUp', () => {
  it.each([
    [5, 10, 1],
    [4, 10, 0],
    [-5, 10, 0],
    [-6, 10, -1],
    [15, 10, 2],
    [-15, 10, -1],
    [-20, 10, -2],
    [0, 7, 0],
    [2, 3, 1],
    [Number.MAX_SAFE_INTEGER, 1, Number.MAX_SAFE_INTEGER],
  ])('rounds %d / %d to %d', (numerator, denominator, expected) => {
    expect(divideRoundHalfUp(numerator, denominator)).toBe(expected);
  });
});

describe('centsToPesos', () => {
  it.each([
    [10040, 100],
    [10049, 100],
    [10050, 101],
    [-50, 0],
    [-51, -1],
    [0, 0],
  ])('converts %d cents to %d pesos', (cents, pesos) => {
    expect(centsToPesos(cents)).toBe(pesos);
  });
});

describe('averagePesos', () => {
  it('rounds a single time', () => {
    // 148.5 cents per occurrence: rounding to cents first would give 2 pesos.
    expect(averagePesos(297, 2)).toBe(1);
    expect(averagePesos(9000000, 9)).toBe(10000);
    expect(averagePesos(100, 2)).toBe(1);
  });

  it('has no average without occurrences', () => {
    expect(averagePesos(5000, 0)).toBeNull();
  });
});

describe('formatPesos', () => {
  it.each([
    [50000, `$${NBSP}50.000`],
    [0, `$${NBSP}0`],
    [1250000, `$${NBSP}1.250.000`],
    [-5000, `-$${NBSP}5.000`],
  ])('formats %d', (pesos, text) => {
    expect(formatPesos(pesos)).toBe(text);
  });
});

describe('formatCompactPesos', () => {
  it.each([
    [0, '0'],
    [850, '850'],
    [999, '999'],
    [1000, `1${NBSP}k`],
    [1250, `1,3${NBSP}k`],
    [850000, `850${NBSP}k`],
    [999949, `999,9${NBSP}k`],
    [999950, `1${NBSP}M`],
    [1200000, `1,2${NBSP}M`],
    [999950000, `1${NBSP}MM`],
    [2500000000, `2,5${NBSP}MM`],
    [1500000000000, `1.500${NBSP}MM`],
    [-850000, `-850${NBSP}k`],
    [-1250, `-1,2${NBSP}k`],
  ])('abbreviates %d', (pesos, text) => {
    expect(formatCompactPesos(pesos)).toBe(text);
  });
});

describe('formatShare', () => {
  it.each([
    [32, 100, `32${NBSP}%`],
    [125, 1000, `13${NBSP}%`],
    [0, 100, `0${NBSP}%`],
    [1, 1000, `<1${NBSP}%`],
    [5, 1000, `1${NBSP}%`],
    [999, 1000, `>99${NBSP}%`],
    [994, 1000, `99${NBSP}%`],
    [100, 100, `100${NBSP}%`],
  ])('formats %d of %d', (part, total, text) => {
    expect(formatShare(part, total)).toBe(text);
  });
});
