import { periods } from '@/lib/weekday-expenses/__tests__/fixtures';
import {
  calendarMonthFor,
  followedPeriodIdFor,
  groupByYear,
  setPeriod,
  setYear,
  summarizeSelection,
  yearState,
} from '@/lib/weekday-expenses/selection/rules';
import type { PeriodRef } from '@/types/weekday-expenses';

const [nov25, dec25, aug26, sep26, dec26] = periods;

const period = (
  id: string,
  name: string,
  month: number,
  year: number
): PeriodRef => ({ id, name, month, year });

describe('followedPeriodIdFor', () => {
  it('takes the active period, even a future one', () => {
    expect(followedPeriodIdFor(periods, dec26.id, '2026-09-15')).toBe(dec26.id);
  });

  it.each([null, 'missing'])(
    'takes the most recent non future period when the active one is %s',
    (active) => {
      expect(followedPeriodIdFor(periods, active, '2026-10-15')).toBe(sep26.id);
    }
  );

  it('counts the current month as not future', () => {
    expect(followedPeriodIdFor(periods, null, '2026-08-01')).toBe(aug26.id);
  });

  it('takes the nearest one when all are future', () => {
    expect(followedPeriodIdFor(periods, null, '2024-01-01')).toBe(nov25.id);
  });

  it('breaks a tie of month by name and then by id', () => {
    const list = [
      period('c', 'Beta', 7, 2026),
      period('b', 'Alfa', 7, 2026),
      period('a', 'Alfa', 7, 2026),
    ];
    expect(followedPeriodIdFor(list, null, '2026-09-01')).toBe('a');
    expect(followedPeriodIdFor(list, null, '2026-01-01')).toBe('a');
  });

  it('has none without periods', () => {
    expect(followedPeriodIdFor([], null, '2026-09-01')).toBeNull();
  });
});

describe('calendarMonthFor', () => {
  it('takes the most recent selected month that is not future', () => {
    expect(calendarMonthFor([nov25, aug26, dec26], '2026-10-15')).toBe(
      '2026-08'
    );
  });

  it('takes the nearest month when all are future', () => {
    expect(calendarMonthFor([dec26, sep26], '2026-01-15')).toBe('2026-09');
  });

  it('takes the current month without a selection', () => {
    expect(calendarMonthFor([], '2026-10-15')).toBe('2026-10');
  });
});

describe('years', () => {
  it('groups from the newest year, months ascending', () => {
    expect(groupByYear([sep26, dec25, dec26, nov25, aug26])).toEqual([
      { year: 2026, periods: [aug26, sep26, dec26] },
      { year: 2025, periods: [nov25, dec25] },
    ]);
  });

  it('tells a full, partial and empty year apart', () => {
    const year = [nov25, dec25];
    expect(yearState(year, [nov25.id, dec25.id, aug26.id])).toBe('all');
    expect(yearState(year, [dec25.id])).toBe('some');
    expect(yearState(year, [aug26.id])).toBe('none');
  });

  it('adds the missing periods of a year, keeping the rest', () => {
    expect(setYear([aug26.id, dec25.id], [nov25, dec25], true)).toEqual([
      aug26.id,
      dec25.id,
      nov25.id,
    ]);
  });

  it('removes only the periods of an unmarked year', () => {
    expect(
      setYear([aug26.id, dec25.id, nov25.id], [nov25, dec25], false)
    ).toEqual([aug26.id]);
  });

  it('marks and unmarks a single period', () => {
    expect(setPeriod([aug26.id], sep26.id, true)).toEqual([aug26.id, sep26.id]);
    expect(setPeriod([aug26.id], aug26.id, true)).toEqual([aug26.id]);
    expect(setPeriod([aug26.id, sep26.id], aug26.id, false)).toEqual([
      sep26.id,
    ]);
  });
});

describe('summarizeSelection', () => {
  it.each([
    [[], 'Ningún periodo'],
    [['missing'], 'Ningún periodo'],
    [[aug26.id], 'Agosto 2026'],
    [[nov25.id, dec25.id], '2025 · 2 periodos'],
    [[aug26.id, sep26.id, dec26.id], '2026 · 3 periodos'],
    [[aug26.id, sep26.id], '2 periodos'],
    [[nov25.id, dec25.id, aug26.id], '3 periodos'],
  ])('describes %j as %s', (ids, text) => {
    expect(summarizeSelection(periods, ids)).toBe(text);
  });

  it('names the period, not the year, when the year has only one', () => {
    const only = period('a', 'Enero 2024', 0, 2024);
    expect(summarizeSelection([...periods, only], ['a'])).toBe('Enero 2024');
  });
});
