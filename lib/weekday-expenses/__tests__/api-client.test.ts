import {
  calendarUrl,
  itemsUrl,
  summaryUrl,
} from '@/lib/weekday-expenses/api-client';

const BASE = '/api/dashboard/weekday-expenses';

describe('summaryUrl', () => {
  it('lists the periods separated by commas', () => {
    expect(summaryUrl(['a'])).toBe(`${BASE}/summary?periodIds=a`);
    expect(summaryUrl(['b', 'a'])).toBe(`${BASE}/summary?periodIds=b,a`);
  });
});

describe('calendarUrl', () => {
  it('asks for one month', () => {
    expect(calendarUrl('2026-08')).toBe(`${BASE}/calendar?month=2026-08`);
  });
});

describe('itemsUrl', () => {
  it('asks for a weekday in total without a reference date', () => {
    expect(
      itemsUrl(
        {
          scope: 'weekday',
          weekday: 5,
          periodIds: ['a', 'b'],
          measure: 'total',
        },
        0
      )
    ).toBe(
      `${BASE}/items?scope=weekday&periodIds=a,b&weekday=5&measure=total&offset=0`
    );
  });

  it('adds the reference date in average and never the occurrences', () => {
    expect(
      itemsUrl(
        {
          scope: 'weekday',
          weekday: 1,
          periodIds: ['a'],
          measure: 'average',
          asOf: '2026-12-28',
          occurrences: 9,
        },
        100
      )
    ).toBe(
      `${BASE}/items?scope=weekday&periodIds=a&weekday=1&measure=average&asOf=2026-12-28&offset=100`
    );
  });

  it('asks for a date with nothing but the date', () => {
    expect(itemsUrl({ scope: 'date', date: '2026-08-31' }, 200)).toBe(
      `${BASE}/items?scope=date&date=2026-08-31&offset=200`
    );
  });
});
