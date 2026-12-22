import {
  buildColumns,
  sanitizeViewState,
  toggleSection,
  toggleSubgroup,
  toggleYear,
} from '@/lib/columnar-plan/view-state';
import { monthRange, toMonthKey } from '@/lib/columnar-plan/months';
import { viewStateSchema } from '@/types/columnar-plan';

const SG1 = '44444444-4444-4444-8444-444444444444';
const SG2 = '55555555-5555-4555-8555-555555555555';
const subgroups = [{ id: SG1, name: 'Hogar', displayOrder: 0 }];
const months = monthRange(toMonthKey(2027, 0), 24); // 2027–2028

describe('sanitizeViewState', () => {
  it('descarta subgrupos inexistentes y años fuera de rango', () => {
    const result = sanitizeViewState(
      {
        collapsedSections: ['expense'],
        collapsedSubgroupIds: [SG1, SG2],
        collapsedYears: [2026, 2027, 2028, 2030],
        compareWithActual: true,
      },
      subgroups,
      months
    );
    expect(result).toEqual({
      collapsedSections: ['expense'],
      collapsedSubgroupIds: [SG1],
      collapsedYears: [2027, 2028],
      compareWithActual: true,
    });
  });

  it('conserva savingBalancesOpen en ambos estados', () => {
    for (const savingBalancesOpen of [true, false]) {
      expect(sanitizeViewState({ savingBalancesOpen }, [], months)).toEqual({
        savingBalancesOpen,
      });
      expect(viewStateSchema.parse({ savingBalancesOpen })).toEqual({
        savingBalancesOpen,
      });
    }
  });

  it('conserva paymentView válido y lo descarta si no es split ni total', () => {
    expect(sanitizeViewState({ paymentView: 'total' }, [], months)).toEqual({
      paymentView: 'total',
    });
    expect(sanitizeViewState({ paymentView: 'split' }, [], months)).toEqual({
      paymentView: 'split',
    });
    expect(
      sanitizeViewState(
        { paymentView: 'other' as unknown as 'split' },
        [],
        months
      )
    ).toEqual({});
  });

  it('tolera un viewState vacío o indefinido', () => {
    expect(sanitizeViewState(undefined, [], months)).toEqual({});
    expect(sanitizeViewState({}, [], months)).toEqual({});
  });
});

describe('toggles', () => {
  it('alternan secciones, subgrupos y años sin mutar', () => {
    const empty = {};
    const a = toggleSection(empty, 'expense');
    expect(a.collapsedSections).toEqual(['expense']);
    expect(empty).toEqual({});
    expect(toggleSection(a, 'expense').collapsedSections).toEqual([]);
    expect(toggleSubgroup({}, SG1).collapsedSubgroupIds).toEqual([SG1]);
    expect(toggleYear({}, 2027).collapsedYears).toEqual([2027]);
    expect(toggleYear({ collapsedYears: [2027] }, 2027).collapsedYears).toEqual(
      []
    );
  });
});

describe('buildColumns', () => {
  it('agrega una columna Total por año y oculta los meses de años colapsados', () => {
    const cols = buildColumns(months, [2027]);
    expect(cols.filter((c) => c.kind === 'month')).toHaveLength(12);
    expect(cols.filter((c) => c.kind === 'year').map((c) => c.year)).toEqual([
      2027, 2028,
    ]);
    expect(cols[0]).toEqual({
      kind: 'year',
      year: 2027,
      collapsed: true,
      partial: false,
    });
  });

  it('marca como parcial un año incompleto', () => {
    const cols = buildColumns(monthRange(toMonthKey(2027, 9), 5), []);
    const years = cols.filter((c) => c.kind === 'year');
    expect(years[0]).toMatchObject({ year: 2027, partial: true });
    expect(years[1]).toMatchObject({ year: 2028, partial: true });
  });
});

describe('viewStateSchema', () => {
  it('rechaza secciones inválidas', () => {
    expect(
      viewStateSchema.safeParse({ collapsedSections: ['otra'] }).success
    ).toBe(false);
    expect(
      viewStateSchema.safeParse({ collapsedSections: ['income'] }).success
    ).toBe(true);
  });
});
