/**
 * Exact rational arithmetic on BigInt. Amounts are divided several times
 * (target → stream → week → day → hour); keeping them as fractions means
 * rounding happens once, at the end, and every expected value can be derived
 * by hand. The compile target is ES6, so BigInt literals (`10n`) are avoided
 * and `BigInt()` calls are used instead.
 */

export interface Rational {
  num: bigint;
  den: bigint;
}

const ZERO = BigInt(0);
const ONE = BigInt(1);
const TWO = BigInt(2);

function abs(value: bigint): bigint {
  return value < ZERO ? -value : value;
}

function gcd(a: bigint, b: bigint): bigint {
  let x = abs(a);
  let y = abs(b);
  while (y !== ZERO) {
    const rest = x % y;
    x = y;
    y = rest;
  }
  return x;
}

export function makeRational(
  num: number | bigint,
  den: number | bigint = 1
): Rational {
  let n = BigInt(num);
  let d = BigInt(den);
  if (d === ZERO) {
    throw new Error('Division by zero');
  }
  if (d < ZERO) {
    n = -n;
    d = -d;
  }
  const divisor = gcd(n, d);
  if (divisor > ONE) {
    n /= divisor;
    d /= divisor;
  }
  if (n === ZERO) {
    d = ONE;
  }
  return { num: n, den: d };
}

export function add(a: Rational, b: Rational): Rational {
  return makeRational(a.num * b.den + b.num * a.den, a.den * b.den);
}

export function subtract(a: Rational, b: Rational): Rational {
  return makeRational(a.num * b.den - b.num * a.den, a.den * b.den);
}

export function multiply(a: Rational, b: Rational): Rational {
  return makeRational(a.num * b.num, a.den * b.den);
}

export function divide(a: Rational, b: Rational): Rational {
  if (b.num === ZERO) {
    throw new Error('Division by zero');
  }
  return makeRational(a.num * b.den, a.den * b.num);
}

export function isZero(value: Rational): boolean {
  return value.num === ZERO;
}

export function isNegative(value: Rational): boolean {
  return value.num < ZERO;
}

/** `round(value * 10^decimals)` half away from zero, as a bigint. */
function roundScaled(value: Rational, decimals: number): bigint {
  let factor = ONE;
  for (let i = 0; i < decimals; i += 1) {
    factor *= BigInt(10);
  }
  const scaled = multiply(value, makeRational(factor));
  const magnitude = abs(scaled.num);
  const rounded = (TWO * magnitude + scaled.den) / (TWO * scaled.den);
  return scaled.num < ZERO ? -rounded : rounded;
}

/** Whole units, .5 away from zero (half-up for non-negative values). */
export function roundToInteger(value: Rational): number {
  const rounded = Number(roundScaled(value, 0));
  return rounded === 0 ? 0 : rounded;
}

/** Rounds to `decimals` fraction digits, .5 away from zero. */
export function roundToDecimals(value: Rational, decimals: number): number {
  const rounded = Number(roundScaled(value, decimals));
  const result = rounded / 10 ** decimals;
  return result === 0 ? 0 : result;
}
