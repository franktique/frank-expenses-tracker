import {
  add,
  divide,
  isZero,
  makeRational,
  multiply,
  roundToDecimals,
  roundToInteger,
  subtract,
} from '../rational';

describe('makeRational', () => {
  it('reduces to lowest terms', () => {
    expect(makeRational(6, 4)).toEqual({
      num: BigInt(3),
      den: BigInt(2),
    });
  });

  it('keeps the sign on the numerator', () => {
    expect(makeRational(1, -2)).toEqual({
      num: BigInt(-1),
      den: BigInt(2),
    });
  });

  it('defaults the denominator to 1', () => {
    expect(makeRational(7)).toEqual({ num: BigInt(7), den: BigInt(1) });
  });

  it('throws on a zero denominator', () => {
    expect(() => makeRational(1, 0)).toThrow('Division by zero');
  });
});

describe('arithmetic', () => {
  it('adds 1/2 + 1/3 = 5/6', () => {
    expect(add(makeRational(1, 2), makeRational(1, 3))).toEqual({
      num: BigInt(5),
      den: BigInt(6),
    });
  });

  it('subtracts 1/3 - 1/2 = -1/6', () => {
    expect(subtract(makeRational(1, 3), makeRational(1, 2))).toEqual({
      num: BigInt(-1),
      den: BigInt(6),
    });
  });

  it('multiplies 2/3 * 3/4 = 1/2', () => {
    expect(multiply(makeRational(2, 3), makeRational(3, 4))).toEqual({
      num: BigInt(1),
      den: BigInt(2),
    });
  });

  it('divides (1/2) / (1/4) = 2', () => {
    expect(divide(makeRational(1, 2), makeRational(1, 4))).toEqual({
      num: BigInt(2),
      den: BigInt(1),
    });
  });

  it('divides by a negative rational keeping the sign on the numerator', () => {
    expect(divide(makeRational(1), makeRational(-2))).toEqual({
      num: BigInt(-1),
      den: BigInt(2),
    });
  });

  it('throws when dividing by zero', () => {
    expect(() => divide(makeRational(1), makeRational(0))).toThrow(
      'Division by zero'
    );
  });

  it('is exact beyond Number.MAX_SAFE_INTEGER', () => {
    // 1.000.000.000.000 x 10^10 = 10^22, impossible to hold in a double.
    const product = multiply(
      makeRational(1_000_000_000_000),
      makeRational(10_000_000_000)
    );
    expect(product).toEqual({
      num: BigInt('1' + '0'.repeat(22)),
      den: BigInt(1),
    });
  });

  it('detects zero', () => {
    expect(isZero(makeRational(0, 5))).toBe(true);
    expect(isZero(makeRational(1, 5))).toBe(false);
  });
});

describe('roundToInteger (half away from zero)', () => {
  it.each([
    [1, 3, 0],
    [2, 3, 1],
    [5, 2, 3],
    [7, 2, 4],
    [1, 2, 1],
    [31_250_5, 10, 31_251],
    [-1, 2, -1],
    [-5, 2, -3],
    [-7, 3, -2],
    [-1, 3, 0],
    [0, 7, 0],
  ])('%i/%i rounds to %i', (num, den, expected) => {
    expect(roundToInteger(makeRational(num, den))).toBe(expected);
  });

  it('rounds values up to 1.000.000.000.000 exactly', () => {
    expect(roundToInteger(makeRational(1_000_000_000_000))).toBe(
      1_000_000_000_000
    );
    expect(roundToInteger(makeRational(1_000_000_000_000, 3))).toBe(
      333_333_333_333
    );
  });
});

describe('roundToDecimals', () => {
  it.each([
    [1, 3, 2, 0.33],
    [2, 3, 2, 0.67],
    [1, 8, 2, 0.13],
    [-1, 8, 2, -0.13],
    [5, 1, 2, 5],
    [1, 2, 0, 1],
  ])('%i/%i with %i decimals is %d', (num, den, decimals, expected) => {
    expect(roundToDecimals(makeRational(num, den), decimals)).toBe(expected);
  });
});
