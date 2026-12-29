import {
  highlightedIndexes,
  joinNames,
} from '@/lib/weekday-expenses/highlight';
import { centsToPesos } from '@/lib/weekday-expenses/money';

describe('highlightedIndexes', () => {
  it('returns the position of the only maximum', () => {
    expect(highlightedIndexes([10, 30, 20])).toEqual([1]);
  });

  it('returns every maximum once amounts are rounded to pesos', () => {
    const values = [10040, 0, 10049].map(centsToPesos);
    expect(highlightedIndexes(values)).toEqual([0, 2]);
  });

  it('highlights nothing without a value above zero', () => {
    expect(highlightedIndexes([0, 0, 0])).toEqual([]);
    expect(highlightedIndexes([-5, -1, 0])).toEqual([]);
    expect(highlightedIndexes([null, null])).toEqual([]);
    expect(highlightedIndexes([])).toEqual([]);
  });

  it('ignores missing values', () => {
    expect(highlightedIndexes([null, 5, null, 5])).toEqual([1, 3]);
  });
});

describe('joinNames', () => {
  it.each([
    [[], ''],
    [['lunes'], 'lunes'],
    [['lunes', 'martes'], 'lunes y martes'],
    [['lunes', 'martes', 'viernes'], 'lunes, martes y viernes'],
  ])('joins %j', (names, text) => {
    expect(joinNames(names)).toBe(text);
  });
});
