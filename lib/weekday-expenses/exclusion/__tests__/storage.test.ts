import {
  EXCLUSION_STORAGE_KEY,
  parseExcludedIds,
  readExcludedIds,
  writeExcludedIds,
} from '../storage';

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

beforeEach(() => {
  window.localStorage.clear();
  jest.restoreAllMocks();
});

describe('excluded categories storage', () => {
  it('keeps the ids in localStorage, once each', () => {
    writeExcludedIds([uuid(1), uuid(2), uuid(1)]);

    expect(window.localStorage.getItem(EXCLUSION_STORAGE_KEY)).toBe(
      JSON.stringify({ version: 1, categoryIds: [uuid(1), uuid(2)] })
    );
    expect(readExcludedIds()).toEqual([uuid(1), uuid(2)]);
  });

  it.each([
    ['nothing', null],
    ['broken JSON', '{'],
    ['another version', `{"version":2,"categoryIds":["${uuid(1)}"]}`],
    ['no list', '{"version":1}'],
    ['null', 'null'],
  ])('excludes nothing with %s', (_, raw) => {
    expect(parseExcludedIds(raw)).toEqual([]);
  });

  it('drops what is not an id and anything past 100', () => {
    const ids = Array.from({ length: 101 }, (_, i) => uuid(i));
    const raw = JSON.stringify({
      version: 1,
      categoryIds: [5, 'abc', ...ids],
    });

    expect(parseExcludedIds(raw)).toEqual(ids.slice(0, 100));
  });

  it('survives an unavailable storage', () => {
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });

    expect(() => writeExcludedIds([uuid(1)])).not.toThrow();
    expect(readExcludedIds()).toEqual([]);
  });
});
