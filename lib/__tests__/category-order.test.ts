import { compareCategories, parseCategorySortOrder } from '../category-order';

describe('compareCategories', () => {
  const sorted = (list: { name: string; sortOrder?: number | null }[]) =>
    [...list].sort(compareCategories).map((c) => c.name);

  it('lists lower numbers first, regardless of the name', () => {
    expect(
      sorted([
        { name: 'Arriendo', sortOrder: 100 },
        { name: 'Mercado', sortOrder: 9 },
        { name: 'Zapatos', sortOrder: 0 },
      ])
    ).toEqual(['Zapatos', 'Mercado', 'Arriendo']);
  });

  it('sorts alphabetically in Spanish when the number is shared', () => {
    expect(
      sorted([
        { name: 'transporte', sortOrder: 10 },
        { name: 'Zapatos', sortOrder: 10 },
        { name: 'Ñapas', sortOrder: 10 },
        { name: 'Óptica', sortOrder: 10 },
        { name: 'Nómina', sortOrder: 10 },
      ])
    ).toEqual(['Nómina', 'Ñapas', 'Óptica', 'transporte', 'Zapatos']);
  });

  it('treats a missing number as 50', () => {
    expect(
      sorted([
        { name: 'C', sortOrder: 51 },
        { name: 'B' },
        { name: 'A', sortOrder: null },
        { name: 'D', sortOrder: 49 },
      ])
    ).toEqual(['D', 'A', 'B', 'C']);
  });
});

describe('parseCategorySortOrder', () => {
  it.each([
    ['0', 0],
    ['50', 50],
    [' 7 ', 7],
    ['999', 999],
  ])('accepts %p', (text, expected) => {
    expect(parseCategorySortOrder(text)).toBe(expected);
  });

  it.each(['', '-1', '1.5', '1000', 'abc'])('rejects %p', (text) => {
    expect(parseCategorySortOrder(text)).toBeNull();
  });
});
