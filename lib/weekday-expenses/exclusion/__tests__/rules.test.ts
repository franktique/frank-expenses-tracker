import {
  searchCategories,
  summarizeExclusion,
  toggleExclusion,
} from '../rules';

const categories = [
  { id: '1', name: 'Teléfono' },
  { id: '2', name: 'Arriendo' },
  { id: '3', name: 'Ánimas' },
];

describe('searchCategories', () => {
  it('orders by name in Spanish', () => {
    expect(searchCategories(categories, '')).toEqual([
      categories[2],
      categories[1],
      categories[0],
    ]);
  });

  it('ignores case, accents and surrounding spaces', () => {
    expect(searchCategories(categories, ' TELEFO ')).toEqual([categories[0]]);
    expect(searchCategories(categories, 'zzz')).toEqual([]);
  });
});

describe('summarizeExclusion', () => {
  it.each([
    [0, 'Excluir categorías'],
    [1, '1 categoría excluida'],
    [3, '3 categorías excluidas'],
  ])('names %i exclusions', (count, text) => {
    expect(summarizeExclusion(count)).toBe(text);
  });
});

describe('toggleExclusion', () => {
  it('adds once and removes', () => {
    expect(toggleExclusion(['a'], 'b', true)).toEqual(['a', 'b']);
    expect(toggleExclusion(['a', 'b'], 'b', true)).toEqual(['a', 'b']);
    expect(toggleExclusion(['a', 'b'], 'a', false)).toEqual(['b']);
  });
});
