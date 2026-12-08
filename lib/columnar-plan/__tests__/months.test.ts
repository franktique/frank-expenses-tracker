/**
 * @jest-environment node
 */
import {
  formatMonthLabel,
  fromMonthKey,
  monthKeyToIso,
  monthRange,
  periodToMonthKey,
  toMonthKey,
} from '../months';

describe('months', () => {
  it('toMonthKey / fromMonthKey son inversas (enero = 0)', () => {
    expect(toMonthKey(2027, 0)).toBe(24324);
    expect(fromMonthKey(24324)).toEqual({ year: 2027, month0: 0 });
    expect(fromMonthKey(toMonthKey(2027, 11))).toEqual({
      year: 2027,
      month0: 11,
    });
  });

  it('monthKeyToIso usa 1–12 con cero a la izquierda', () => {
    expect(monthKeyToIso(24324)).toBe('2027-01');
    expect(monthKeyToIso(toMonthKey(2027, 11))).toBe('2027-12');
  });

  it('formatMonthLabel devuelve abreviatura en español', () => {
    expect(formatMonthLabel(24324)).toBe('ene 2027');
    expect(formatMonthLabel(toMonthKey(2027, 11))).toBe('dic 2027');
  });

  it('cruza de año: dic 2027 + 1 = ene 2028', () => {
    const next = fromMonthKey(toMonthKey(2027, 11) + 1);
    expect(next).toEqual({ year: 2028, month0: 0 });
  });

  it('periodToMonthKey empareja periods.month 0–11 sin ±1', () => {
    expect(periodToMonthKey({ year: 2027, month: 0 })).toBe(
      monthRange(toMonthKey(2027, 0), 12)[0]
    );
    expect(periodToMonthKey({ year: 2027, month: 11 })).toBe(
      toMonthKey(2027, 11)
    );
  });

  it('monthRange devuelve claves consecutivas', () => {
    expect(monthRange(10, 3)).toEqual([10, 11, 12]);
    expect(monthRange(10, 0)).toEqual([]);
  });
});
