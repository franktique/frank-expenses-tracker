import type { IncomeStream } from '@/types/business-projections';
import {
  addStream,
  equalSplitPercentages,
  removeStream,
  switchSplitMode,
} from '../split';

const stream = (
  name: string,
  percentage: number | null = null,
  calendar: IncomeStream['calendar'] = null
): IncomeStream => ({ name, percentage, calendar });

describe('equalSplitPercentages', () => {
  it.each([
    [1, [100]],
    [2, [50, 50]],
    [3, [33.33, 33.33, 33.34]],
    [4, [25, 25, 25, 25]],
    [7, [14.28, 14.28, 14.28, 14.28, 14.28, 14.28, 14.32]],
  ])('splits among %i streams', (count, expected) => {
    expect(equalSplitPercentages(count)).toEqual(expected);
  });

  it('returns nothing for zero streams', () => {
    expect(equalSplitPercentages(0)).toEqual([]);
  });
});

describe('switchSplitMode', () => {
  const calendar = { daysPerWeek: 3, hoursPerDay: 4 };

  it('pre-fills equal → percentage, remainder to the last stream', () => {
    const streams = [stream('A'), stream('B', null, calendar), stream('C')];
    expect(switchSplitMode(streams, 'percentage')).toEqual([
      { name: 'A', percentage: 33.33, calendar: null },
      { name: 'B', percentage: 33.33, calendar },
      { name: 'C', percentage: 33.34, calendar: null },
    ]);
  });

  it('discards percentages percentage → equal', () => {
    const streams = [stream('A', 70), stream('B', 30, calendar)];
    expect(switchSplitMode(streams, 'equal')).toEqual([
      { name: 'A', percentage: null, calendar: null },
      { name: 'B', percentage: null, calendar },
    ]);
  });

  it('does not mutate its input', () => {
    const streams = [stream('A'), stream('B')];
    switchSplitMode(streams, 'percentage');
    expect(streams).toEqual([stream('A'), stream('B')]);
  });
});

describe('addStream', () => {
  it('starts a new stream at 0 % in percentage mode', () => {
    expect(addStream([stream('A', 100)], 'percentage', 'Flujo 2')).toEqual([
      stream('A', 100),
      stream('Flujo 2', 0),
    ]);
  });

  it('keeps shares implicit (null) in equal mode', () => {
    expect(addStream([stream('A')], 'equal', 'Flujo 2')).toEqual([
      stream('A'),
      stream('Flujo 2'),
    ]);
  });

  it('refuses to exceed 20 streams', () => {
    const twenty = Array.from({ length: 20 }, (_, i) => stream(`F${i}`));
    expect(addStream(twenty, 'equal', 'Extra')).toEqual(twenty);
  });
});

describe('removeStream', () => {
  it('removes in equal mode, leaving 1/n automatically', () => {
    expect(removeStream([stream('A'), stream('B'), stream('C')], 1)).toEqual([
      stream('A'),
      stream('C'),
    ]);
  });

  it('keeps the other percentages untouched', () => {
    expect(removeStream([stream('A', 70), stream('B', 30)], 1)).toEqual([
      stream('A', 70),
    ]);
  });

  it('never removes the last stream', () => {
    expect(removeStream([stream('A')], 0)).toEqual([stream('A')]);
  });

  it('ignores an index outside the list', () => {
    expect(removeStream([stream('A'), stream('B')], 5)).toEqual([
      stream('A'),
      stream('B'),
    ]);
  });
});
