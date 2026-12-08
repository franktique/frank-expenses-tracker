import {
  buildMonthCopyChanges,
  buildPreloadChanges,
  buildPreloadPreview,
  countNewRows,
  countUnmatchedRows,
  parsePreloadSource,
  setItemIncluded,
  type PreloadSource,
} from '../preload-mapping';
import type { ColumnarRow } from '@/types/columnar-plan';

const CAT_RENT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const CAT_FOOD = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
const CAT_NEW = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';

const row = (over: Partial<ColumnarRow> & Pick<ColumnarRow, 'id'>) =>
  ({
    section: 'expense',
    name: 'x',
    categoryId: null,
    categoryDeleted: false,
    subgroupId: null,
    displayOrder: 0,
    isHidden: false,
    ...over,
  }) as ColumnarRow;

const SALARY = row({ id: 'r-salary', section: 'income', name: 'Salario' });
const FREELANCE = row({
  id: 'r-free',
  section: 'income',
  name: 'Freelance',
  displayOrder: 1,
  isHidden: true,
});
const RENT = row({ id: 'r-rent', name: 'Arriendo', categoryId: CAT_RENT });
const FOOD = row({
  id: 'r-food',
  name: 'Mercado',
  categoryId: CAT_FOOD,
  isHidden: true,
});
const SAVING = row({ id: 'r-sav', section: 'saving', name: 'Fondo' });
const PLAN = [SALARY, FREELANCE, RENT, FOOD, SAVING];

const MONTHS = [100, 101, 102];
let n = 0;
const newId = () => `new-${++n}`;
beforeEach(() => {
  n = 0;
});

const SOURCE: PreloadSource = {
  categories: [
    { categoryId: CAT_RENT, categoryName: 'Arriendo', amount: 150000000 },
    { categoryId: CAT_FOOD, categoryName: 'Mercado', amount: 40000000 },
    { categoryId: CAT_NEW, categoryName: 'Gimnasio', amount: 9000000 },
  ],
  incomes: [
    { name: '  salario ', amount: 1000000000 },
    { name: 'Salario', amount: 50000000 },
    { name: 'Bono', amount: 20000000 },
    { name: 'freelance', amount: 30000000 },
  ],
};

describe('buildPreloadPreview', () => {
  it('empareja ingresos por nombre normalizado y suma los repetidos', () => {
    const { items } = buildPreloadPreview(SOURCE, PLAN, {});
    const salary = items.find(
      (i) => i.section === 'income' && i.amount === 1050000000
    );
    expect(salary?.target).toMatchObject({
      kind: 'existing',
      rowId: 'r-salary',
    });
  });

  it('sin coincidencia → fila nueva; categoría ausente → fila nueva de Gastos', () => {
    const { items } = buildPreloadPreview(SOURCE, PLAN, {});
    const bono = items.find((i) => i.sourceLabel === 'Bono');
    expect(bono?.target).toEqual({ kind: 'new', name: 'Bono' });
    const gym = items.find((i) => i.sourceLabel === 'Gimnasio');
    expect(gym?.target).toEqual({
      kind: 'new',
      name: 'Gimnasio',
      categoryId: CAT_NEW,
    });
    expect(countNewRows(buildPreloadPreview(SOURCE, PLAN, {}))).toBe(2);
  });

  it('marca los destinos ocultos y no los des-oculta', () => {
    const { items } = buildPreloadPreview(SOURCE, PLAN, {});
    const food = items.find((i) => i.sourceLabel === 'Mercado');
    expect(food?.target).toMatchObject({ kind: 'existing', hidden: true });
    const free = items.find((i) => i.sourceLabel === 'freelance');
    expect(free?.target).toMatchObject({ rowId: 'r-free', hidden: true });
  });

  it('no crea filas nuevas para elementos en 0', () => {
    const src: PreloadSource = {
      categories: [{ categoryId: CAT_NEW, categoryName: 'Gym', amount: 0 }],
      incomes: [{ name: 'Otro', amount: 0 }],
    };
    expect(buildPreloadPreview(src, PLAN, {}).items).toHaveLength(0);
  });

  it('"Agrupar todo en Ingreso principal" va a la primera fila de Ingresos', () => {
    const { items } = buildPreloadPreview(SOURCE, PLAN, {
      groupIncomes: true,
    });
    const incomes = items.filter((i) => i.section === 'income');
    expect(incomes).toHaveLength(1);
    expect(incomes[0].amount).toBe(1100000000);
    expect(incomes[0].target).toMatchObject({
      kind: 'existing',
      rowId: 'r-salary',
    });
  });

  it('agrupar sin filas de Ingresos crea "Ingreso principal"', () => {
    const { items } = buildPreloadPreview(SOURCE, [RENT, SAVING], {
      groupIncomes: true,
    });
    const income = items.find((i) => i.section === 'income');
    expect(income?.target).toEqual({ kind: 'new', name: 'Ingreso principal' });
  });
});

describe('buildPreloadChanges', () => {
  const total = (
    changes: { rowId: string; monthKey: number; after: number }[],
    rowIds: string[],
    mk: number
  ) =>
    changes
      .filter((c) => c.monthKey === mk && rowIds.includes(c.rowId))
      .reduce((s, c) => s + c.after, 0);

  it('modo replace: totales del mes = totales de la fuente, sin recortes', () => {
    const preview = buildPreloadPreview(SOURCE, PLAN, {});
    const { changes, createRows } = buildPreloadChanges(
      preview,
      MONTHS,
      'replace',
      new Map(),
      newId
    );
    const incomeIds = ['r-salary', 'r-free', 'new-1'];
    const expenseIds = ['r-rent', 'r-food', 'new-2'];
    expect(createRows).toEqual([
      { id: 'new-1', section: 'income', name: 'Bono' },
      {
        id: 'new-2',
        section: 'expense',
        categoryId: CAT_NEW,
        name: 'Gimnasio',
      },
    ]);
    for (const mk of MONTHS) {
      expect(total(changes, incomeIds, mk)).toBe(1100000000);
      expect(total(changes, expenseIds, mk)).toBe(199000000);
    }
  });

  it('no toca la sección Ahorros', () => {
    const preview = buildPreloadPreview(SOURCE, PLAN, {});
    const { changes } = buildPreloadChanges(
      preview,
      MONTHS,
      'replace',
      new Map(),
      newId
    );
    expect(changes.some((c) => c.rowId === 'r-sav')).toBe(false);
  });

  it('escribe en filas ocultas sin des-ocultarlas (solo cambios de celdas)', () => {
    const preview = buildPreloadPreview(SOURCE, PLAN, {});
    const { changes } = buildPreloadChanges(
      preview,
      MONTHS,
      'replace',
      new Map(),
      newId
    );
    expect(changes.filter((c) => c.rowId === 'r-food')).toHaveLength(3);
  });

  it('replace registra before real y omite celdas sin cambio', () => {
    const cells = new Map([
      ['r-rent:100', 150000000],
      ['r-rent:101', 5],
    ]);
    const preview = buildPreloadPreview(SOURCE, PLAN, {});
    const { changes } = buildPreloadChanges(
      preview,
      MONTHS,
      'replace',
      cells,
      newId
    );
    const rent = changes.filter((c) => c.rowId === 'r-rent');
    expect(rent).toEqual([
      { rowId: 'r-rent', monthKey: 101, before: 5, after: 150000000 },
      { rowId: 'r-rent', monthKey: 102, before: 0, after: 150000000 },
    ]);
  });

  it('fillEmpty solo llena celdas en 0', () => {
    const cells = new Map([['r-rent:100', 7]]);
    const preview = buildPreloadPreview(SOURCE, PLAN, {});
    const { changes } = buildPreloadChanges(
      preview,
      MONTHS,
      'fillEmpty',
      cells,
      newId
    );
    const rent = changes.filter((c) => c.rowId === 'r-rent');
    expect(rent.map((c) => c.monthKey)).toEqual([101, 102]);
  });

  it('las filas nuevas desmarcadas no se crean ni reciben celdas', () => {
    let preview = buildPreloadPreview(SOURCE, PLAN, {});
    const gym = preview.items.find((i) => i.sourceLabel === 'Gimnasio')!;
    preview = setItemIncluded(preview, gym.key, false);
    const { changes, createRows } = buildPreloadChanges(
      preview,
      MONTHS,
      'replace',
      new Map(),
      newId
    );
    expect(createRows.map((r) => r.section)).toEqual(['income']);
    expect(changes.every((c) => c.rowId !== 'new-2')).toBe(true);
    expect(countNewRows(preview)).toBe(1);
  });

  it('un destino existente desmarcado se omite', () => {
    let preview = buildPreloadPreview(SOURCE, PLAN, {});
    const rent = preview.items.find((i) => i.sourceLabel === 'Arriendo')!;
    preview = setItemIncluded(preview, rent.key, false);
    const { changes } = buildPreloadChanges(
      preview,
      MONTHS,
      'replace',
      new Map(),
      newId
    );
    expect(changes.some((c) => c.rowId === 'r-rent')).toBe(false);
  });
});

describe('buildPreloadChanges: filas sin origen (US5/AC6)', () => {
  const EXTRA_INC = row({
    id: 'r-extra-inc',
    section: 'income',
    name: 'Arriendos',
    displayOrder: 5,
    isHidden: true,
  });
  const EXTRA_EXP = row({
    id: 'r-extra-exp',
    name: 'Viajes',
    categoryId: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
  });
  const PLAN2 = [...PLAN, EXTRA_INC, EXTRA_EXP];
  const cells = new Map([
    ['r-extra-inc:100', 700],
    ['r-extra-exp:101', 800],
    ['r-extra-exp:102', 0],
    ['r-sav:100', 900],
  ]);

  it('replace pone en 0 las filas de Ingresos/Gastos sin origen (incluidas ocultas), sin tocar Ahorros', () => {
    const preview = buildPreloadPreview(SOURCE, PLAN2, {});
    const { changes } = buildPreloadChanges(
      preview,
      MONTHS,
      'replace',
      cells,
      newId,
      PLAN2
    );
    expect(changes.filter((c) => c.rowId === 'r-extra-inc')).toEqual([
      { rowId: 'r-extra-inc', monthKey: 100, before: 700, after: 0 },
    ]);
    expect(changes.filter((c) => c.rowId === 'r-extra-exp')).toEqual([
      { rowId: 'r-extra-exp', monthKey: 101, before: 800, after: 0 },
    ]);
    expect(changes.some((c) => c.rowId === 'r-sav')).toBe(false);
    expect(countUnmatchedRows(preview, PLAN2)).toBe(2);
  });

  it('fillEmpty no pone nada en 0', () => {
    const preview = buildPreloadPreview(SOURCE, PLAN2, {});
    const { changes } = buildPreloadChanges(
      preview,
      MONTHS,
      'fillEmpty',
      cells,
      newId,
      PLAN2
    );
    expect(changes.some((c) => c.rowId.startsWith('r-extra'))).toBe(false);
  });

  it('un destino desmarcado no cuenta como sin origen', () => {
    let preview = buildPreloadPreview(SOURCE, PLAN2, {});
    const rent = preview.items.find((i) => i.sourceLabel === 'Arriendo')!;
    preview = setItemIncluded(preview, rent.key, false);
    const { changes } = buildPreloadChanges(
      preview,
      MONTHS,
      'replace',
      cells,
      newId,
      PLAN2
    );
    expect(changes.some((c) => c.rowId === 'r-rent')).toBe(false);
    expect(countUnmatchedRows(preview, PLAN2)).toBe(2);
  });

  it('con ingresos agrupados, las demás filas de ingreso quedan en 0', () => {
    const preview = buildPreloadPreview(SOURCE, PLAN2, { groupIncomes: true });
    const c2 = new Map([['r-free:100', 55]]);
    const { changes } = buildPreloadChanges(
      preview,
      MONTHS,
      'replace',
      c2,
      newId,
      PLAN2
    );
    expect(changes).toContainEqual({
      rowId: 'r-free',
      monthKey: 100,
      before: 55,
      after: 0,
    });
  });
});

describe('buildMonthCopyChanges (otro mes del plan)', () => {
  const cells = new Map([
    ['a:100', 10],
    ['b:100', 20],
    ['b:101', 3],
  ]);
  it('replace copia todas las filas, incluidas las ocultas', () => {
    const out = buildMonthCopyChanges(
      100,
      [100, 101, 102],
      ['a', 'b'],
      cells,
      'replace'
    );
    expect(out).toEqual([
      { rowId: 'a', monthKey: 101, before: 0, after: 10 },
      { rowId: 'b', monthKey: 101, before: 3, after: 20 },
      { rowId: 'a', monthKey: 102, before: 0, after: 10 },
      { rowId: 'b', monthKey: 102, before: 0, after: 20 },
    ]);
  });
  it('fillEmpty no pisa celdas con valor', () => {
    const out = buildMonthCopyChanges(
      100,
      [101],
      ['a', 'b'],
      cells,
      'fillEmpty'
    );
    expect(out).toEqual([{ rowId: 'a', monthKey: 101, before: 0, after: 10 }]);
  });
});

describe('parsePreloadSource', () => {
  it('convierte montos decimales a centavos', () => {
    expect(
      parsePreloadSource({
        categories: [{ categoryId: 'c', categoryName: 'A', amount: '1500.5' }],
        incomes: [{ name: 'S', amount: '10' }],
      })
    ).toEqual({
      categories: [{ categoryId: 'c', categoryName: 'A', amount: 150050 }],
      incomes: [{ name: 'S', amount: 1000 }],
    });
  });
});
