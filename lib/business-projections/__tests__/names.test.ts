import {
  copyName,
  findDuplicateIndexes,
  graphemeLength,
  isDuplicateName,
  nextStreamName,
} from '../names';

describe('graphemeLength', () => {
  it.each([
    ['', 0],
    ['hola', 4],
    ['  hola  ', 4],
    ['café', 4],
    ['café', 4],
    ['👨‍👩‍👧‍👦', 1],
    ['🇨🇴', 1],
    ['a😀b', 3],
  ])('counts %p as %i', (text, expected) => {
    expect(graphemeLength(text)).toBe(expected);
  });
});

describe('copyName', () => {
  it('appends the suffix', () => {
    expect(copyName('X')).toBe('X (copia)');
  });

  it('does not number or collapse repeated copies', () => {
    expect(copyName('X (copia)')).toBe('X (copia) (copia)');
  });

  it('trims the base first', () => {
    expect(copyName('  X  ')).toBe('X (copia)');
  });

  it('cuts the base so the whole suffix fits in 100 graphemes', () => {
    const result = copyName('a'.repeat(100));
    expect(result).toBe('a'.repeat(92) + ' (copia)');
    expect(graphemeLength(result)).toBe(100);
  });

  it('cuts by graphemes, never inside an emoji', () => {
    const result = copyName('😀'.repeat(100));
    expect(result).toBe('😀'.repeat(92) + ' (copia)');
    expect(graphemeLength(result)).toBe(100);
  });
});

describe('nextStreamName', () => {
  it('starts at Flujo 1', () => {
    expect(nextStreamName([])).toBe('Flujo 1');
  });

  it('gives the smallest free number', () => {
    expect(nextStreamName(['Flujo 1', 'Flujo 3'])).toBe('Flujo 2');
    expect(nextStreamName(['Flujo 1', 'Flujo 2'])).toBe('Flujo 3');
  });

  it('compares trimmed and case-insensitive', () => {
    expect(nextStreamName([' flujo 1 ', 'FLUJO 2'])).toBe('Flujo 3');
  });

  it('ignores unrelated names', () => {
    expect(nextStreamName(['Consultoría'])).toBe('Flujo 1');
  });
});

describe('duplicate detection', () => {
  it('matches trimmed, case-insensitive names', () => {
    expect(isDuplicateName(' ventas ', ['Ventas', 'Otro'])).toBe(true);
    expect(isDuplicateName('Ventas', ['Otro'])).toBe(false);
  });

  it('never treats empty names as duplicates', () => {
    expect(isDuplicateName('  ', ['', ' '])).toBe(false);
  });

  it('lists every index that shares a name', () => {
    expect(
      findDuplicateIndexes(['Ventas', ' ventas ', 'Otro', '', ''])
    ).toEqual([0, 1]);
    expect(findDuplicateIndexes(['A', 'B'])).toEqual([]);
  });
});
