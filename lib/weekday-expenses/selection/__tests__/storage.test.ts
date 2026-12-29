import { periods } from '@/lib/weekday-expenses/__tests__/fixtures';
import {
  INITIAL_STATE,
  parseState,
  readState,
  storageKey,
  writeState,
  type StoredState,
} from '@/lib/weekday-expenses/selection/storage';

const saved: StoredState = {
  version: 1,
  view: 'calendar',
  measure: 'average',
  selectionMode: 'custom',
  periodIds: [periods[0].id, periods[2].id],
  followedPeriodId: periods[4].id,
  calendarMonth: '2026-05',
};

it('starts on the week view, total, following, with nothing chosen', () => {
  expect(INITIAL_STATE).toEqual({
    version: 1,
    view: 'week',
    measure: 'total',
    selectionMode: 'follow',
    periodIds: [],
    followedPeriodId: null,
    calendarMonth: null,
  });
});

it('reads back every field that was written', () => {
  writeState('some-key', saved);
  expect(readState('some-key')).toEqual(saved);
});

it('accepts the nullable fields as null', () => {
  const value = { ...saved, followedPeriodId: null, calendarMonth: null };
  expect(parseState(JSON.stringify(value))).toEqual(value);
});

it.each<[string, unknown]>([
  ['another version', { ...saved, version: 2 }],
  ['an unknown view', { ...saved, view: 'year' }],
  ['an unknown measure', { ...saved, measure: 'median' }],
  ['an unknown mode', { ...saved, selectionMode: 'all' }],
  ['ids that are not a list', { ...saved, periodIds: periods[0].id }],
  ['an id that is not a UUID', { ...saved, periodIds: ['abc'] }],
  ['a followed id that is not a UUID', { ...saved, followedPeriodId: 3 }],
  ['a month out of range', { ...saved, calendarMonth: '2026-13' }],
  ['a missing field', { ...saved, calendarMonth: undefined }],
  ['null', null],
  ['a list', []],
])('uses the initial state for %s', (_, value) => {
  expect(parseState(JSON.stringify(value))).toEqual(INITIAL_STATE);
});

it.each([null, '{not json'])('uses the initial state for %j', (raw) => {
  expect(parseState(raw)).toEqual(INITIAL_STATE);
});

it('survives a storage that throws', () => {
  const get = jest
    .spyOn(window.sessionStorage, 'getItem')
    .mockImplementation(() => {
      throw new Error('denied');
    });
  const set = jest
    .spyOn(window.sessionStorage, 'setItem')
    .mockImplementation(() => {
      throw new Error('denied');
    });

  expect(readState('some-key')).toEqual(INITIAL_STATE);
  expect(() => writeState('some-key', saved)).not.toThrow();
  get.mockRestore();
  set.mockRestore();
});

it('uses one key for the main window and one per panel position', () => {
  const main = {} as { parent: unknown };
  main.parent = main;
  const first = {} as { parent: unknown };
  const second = {} as { parent: unknown };
  const parent = { frames: { length: 2, 0: first, 1: second } };
  first.parent = parent;
  second.parent = parent;

  expect(
    [main, first, second].map((w) => storageKey(w as unknown as Window))
  ).toEqual([
    'budget-tracker-weekday-expenses:main',
    'budget-tracker-weekday-expenses:panel-0',
    'budget-tracker-weekday-expenses:panel-1',
  ]);
});
