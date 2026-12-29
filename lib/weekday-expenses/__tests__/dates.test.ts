import {
  WEEKDAY_NAMES,
  WEEKDAY_PLURALS,
  addMonths,
  capitalizeFirst,
  clampMonth,
  colombiaToday,
  daysOfMonth,
  formatLongDate,
  formatMonth,
  periodMonthKey,
  weekdayOf,
} from '@/lib/weekday-expenses/dates';

describe('colombiaToday', () => {
  it.each([
    ['2026-12-29T04:59:59Z', '2026-12-28'],
    ['2026-12-29T05:00:00Z', '2026-12-29'],
    ['2027-01-01T03:00:00Z', '2026-12-31'],
  ])('reads %s as %s in Colombia', (instant, date) => {
    expect(colombiaToday(new Date(instant))).toBe(date);
  });

  it('does not depend on the time zone of the device', () => {
    const original = process.env.TZ;
    try {
      for (const zone of ['Asia/Tokyo', 'Pacific/Honolulu', 'UTC']) {
        process.env.TZ = zone;
        expect(colombiaToday(new Date('2026-12-29T04:59:59Z'))).toBe(
          '2026-12-28'
        );
        expect(weekdayOf('2026-12-28')).toBe(1);
        expect(daysOfMonth('2026-12')).toHaveLength(31);
      }
    } finally {
      process.env.TZ = original;
    }
  });
});

describe('periodMonthKey', () => {
  it('treats the period month as zero based', () => {
    expect(periodMonthKey({ month: 0, year: 2026 })).toBe('2026-01');
    expect(periodMonthKey({ month: 11, year: 2026 })).toBe('2026-12');
  });
});

describe('weekdayOf', () => {
  it.each([
    ['2026-08-31', 1],
    ['2026-09-01', 2],
    ['2026-09-02', 3],
    ['2026-09-03', 4],
    ['2026-09-04', 5],
    ['2026-09-05', 6],
    ['2026-09-06', 7],
    ['2028-02-29', 2],
  ])('numbers %s as %d', (date, weekday) => {
    expect(weekdayOf(date)).toBe(weekday);
  });
});

describe('daysOfMonth', () => {
  it('lists every date of the month in order', () => {
    const days = daysOfMonth('2026-09');
    expect(days).toHaveLength(30);
    expect(days.slice(0, 2)).toEqual(['2026-09-01', '2026-09-02']);
    expect(days[29]).toBe('2026-09-30');
  });

  it('knows leap years', () => {
    expect(daysOfMonth('2028-02')).toHaveLength(29);
    expect(daysOfMonth('2027-02')).toHaveLength(28);
    expect(daysOfMonth('2100-02')).toHaveLength(28);
  });
});

describe('addMonths', () => {
  it.each([
    ['2026-08', 1, '2026-09'],
    ['2026-12', 1, '2027-01'],
    ['2027-01', -1, '2026-12'],
    ['2026-08', -20, '2024-12'],
    ['2026-08', 0, '2026-08'],
  ])('moves %s by %d to %s', (month, offset, expected) => {
    expect(addMonths(month, offset)).toBe(expected);
  });
});

describe('texts', () => {
  it('writes months and dates in Spanish', () => {
    expect(formatMonth('2026-08')).toBe('agosto de 2026');
    expect(formatMonth('2027-01')).toBe('enero de 2027');
    expect(formatLongDate('2026-08-31')).toBe('31 de agosto de 2026');
    expect(formatLongDate('2026-12-05')).toBe('5 de diciembre de 2026');
  });

  it('capitalizes the first letter only', () => {
    expect(capitalizeFirst('sábados y domingos')).toBe('Sábados y domingos');
    expect(capitalizeFirst('')).toBe('');
  });

  it('names the weekdays from monday to sunday', () => {
    expect(WEEKDAY_NAMES).toEqual({
      1: 'lunes',
      2: 'martes',
      3: 'miércoles',
      4: 'jueves',
      5: 'viernes',
      6: 'sábado',
      7: 'domingo',
    });
    expect(WEEKDAY_PLURALS).toEqual({
      1: 'lunes',
      2: 'martes',
      3: 'miércoles',
      4: 'jueves',
      5: 'viernes',
      6: 'sábados',
      7: 'domingos',
    });
  });
});

describe('clampMonth', () => {
  it.each([
    ['1999-12', '2000-01'],
    ['2000-01', '2000-01'],
    ['2026-08', '2026-08'],
    ['9998-12', '9998-12'],
    ['9999-01', '9998-12'],
    ['10000-01', '9998-12'],
  ])('keeps %s within the months that can be queried', (month, expected) => {
    expect(clampMonth(month)).toBe(expected);
  });
});
