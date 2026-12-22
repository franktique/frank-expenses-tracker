import {
  buildMonthCopyChanges,
  buildPreloadChanges,
  buildPreloadPreview,
  countNewRows,
  countCellsToZero,
  parsePreloadSource,
  setItemIncluded,
  type PreloadSource,
} from '../preload-mapping';
import { cellKey } from '../cell-key';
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
    {
      categoryId: CAT_RENT,
      categoryName: 'Arriendo',
      amounts: { debit: 100000000, credit: 50000000 },
    },
    {
      categoryId: CAT_FOOD,
      categoryName: 'Mercado',
      amounts: { debit: 40000000, credit: 0 },
    },
    {
      categoryId: CAT_NEW,
      categoryName: 'Gimnasio',
      amounts: { debit: 0, credit: 9000000 },
    },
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
    const salary = items.find((i) => i.key === 'income:salario');
    expect(salary).toEqual({
      key: 'income:salario',
      section: 'income',
      sourceLabel: 'salario',
      amounts: { debit: 1050000000, credit: 0 },
      target: {
        kind: 'existing',
        rowId: 'r-salary',
        name: 'Salario',
        hidden: false,
      },
      include: true,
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
    expect(food?.target).toEqual({
      kind: 'existing',
      rowId: 'r-food',
      name: 'Mercado',
      hidden: true,
    });
    const free = items.find((i) => i.sourceLabel === 'freelance');
    expect(free?.target).toEqual({
      kind: 'existing',
      rowId: 'r-free',
      name: 'Freelance',
      hidden: true,
    });
  });

  it('no crea filas nuevas para elementos en 0', () => {
    const src: PreloadSource = {
      categories: [
        {
          categoryId: CAT_NEW,
          categoryName: 'Gym',
          amounts: { debit: 0, credit: 0 },
        },
      ],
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
    expect(incomes[0].amounts).toEqual({ debit: 1100000000, credit: 0 });
    expect(incomes[0].target).toEqual({
      kind: 'existing',
      rowId: 'r-salary',
      name: 'Salario',
      hidden: false,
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

  it('modo replace: Débito y Crédito de cada fila se escriben por separado', () => {
    const preview = buildPreloadPreview(SOURCE, PLAN, {});
    const { changes } = buildPreloadChanges(
      preview,
      [100],
      'replace',
      new Map(),
      newId
    );
    expect(changes.filter((c) => c.rowId === 'r-rent')).toEqual([
      {
        rowId: 'r-rent',
        monthKey: 100,
        paymentType: 'debit',
        before: 0,
        after: 100000000,
      },
      {
        rowId: 'r-rent',
        monthKey: 100,
        paymentType: 'credit',
        before: 0,
        after: 50000000,
      },
    ]);
  });

  it('los ingresos solo escriben Débito', () => {
    const preview = buildPreloadPreview(SOURCE, PLAN, {});
    const { changes } = buildPreloadChanges(
      preview,
      [100],
      'replace',
      new Map(),
      newId
    );
    expect(changes.filter((c) => c.rowId === 'r-salary')).toEqual([
      {
        rowId: 'r-salary',
        monthKey: 100,
        paymentType: 'debit',
        before: 0,
        after: 1050000000,
      },
    ]);
  });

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
      [cellKey('r-rent', 100, 'debit'), 100000000],
      [cellKey('r-rent', 100, 'credit'), 50000000],
      [cellKey('r-rent', 101, 'debit'), 5],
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
      {
        rowId: 'r-rent',
        monthKey: 101,
        paymentType: 'debit',
        before: 5,
        after: 100000000,
      },
      {
        rowId: 'r-rent',
        monthKey: 101,
        paymentType: 'credit',
        before: 0,
        after: 50000000,
      },
      {
        rowId: 'r-rent',
        monthKey: 102,
        paymentType: 'debit',
        before: 0,
        after: 100000000,
      },
      {
        rowId: 'r-rent',
        monthKey: 102,
        paymentType: 'credit',
        before: 0,
        after: 50000000,
      },
    ]);
  });

  it('replace con Crédito en 0 borra el Crédito existente', () => {
    const cells = new Map([
      [cellKey('r-food', 100, 'debit'), 40000000],
      [cellKey('r-food', 100, 'credit'), 777],
    ]);
    const preview = buildPreloadPreview(SOURCE, PLAN, {});
    const { changes } = buildPreloadChanges(
      preview,
      [100],
      'replace',
      cells,
      newId
    );
    expect(changes.filter((c) => c.rowId === 'r-food')).toEqual([
      {
        rowId: 'r-food',
        monthKey: 100,
        paymentType: 'credit',
        before: 777,
        after: 0,
      },
    ]);
  });

  it('fillEmpty evalúa cada subcolumna: conserva Débito y llena Crédito', () => {
    const cells = new Map([[cellKey('r-rent', 100, 'debit'), 7]]);
    const preview = buildPreloadPreview(SOURCE, PLAN, {});
    const { changes } = buildPreloadChanges(
      preview,
      MONTHS,
      'fillEmpty',
      cells,
      newId
    );
    expect(
      changes.filter((c) => c.rowId === 'r-rent' && c.monthKey === 100)
    ).toEqual([
      {
        rowId: 'r-rent',
        monthKey: 100,
        paymentType: 'credit',
        before: 0,
        after: 50000000,
      },
    ]);
    expect(
      changes.filter((c) => c.rowId === 'r-rent' && c.monthKey === 101)
    ).toHaveLength(2);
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

describe('buildPreloadChanges: filas sin origen', () => {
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
    [cellKey('r-extra-inc', 100, 'debit'), 700],
    [cellKey('r-extra-exp', 101, 'debit'), 800],
    [cellKey('r-extra-exp', 101, 'credit'), 30],
    [cellKey('r-extra-exp', 102, 'debit'), 0],
    [cellKey('r-sav', 100, 'debit'), 900],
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
      {
        rowId: 'r-extra-inc',
        monthKey: 100,
        paymentType: 'debit',
        before: 700,
        after: 0,
      },
    ]);
    expect(changes.filter((c) => c.rowId === 'r-extra-exp')).toEqual([
      {
        rowId: 'r-extra-exp',
        monthKey: 101,
        paymentType: 'debit',
        before: 800,
        after: 0,
      },
      {
        rowId: 'r-extra-exp',
        monthKey: 101,
        paymentType: 'credit',
        before: 30,
        after: 0,
      },
    ]);
    expect(changes.some((c) => c.rowId === 'r-sav')).toBe(false);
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
    expect(changes.filter((c) => c.rowId.startsWith('r-extra'))).toHaveLength(
      3
    );
  });

  it('con ingresos agrupados, las demás filas de ingreso quedan en 0', () => {
    const preview = buildPreloadPreview(SOURCE, PLAN2, { groupIncomes: true });
    const c2 = new Map([[cellKey('r-free', 100, 'debit'), 55]]);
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
      paymentType: 'debit',
      before: 55,
      after: 0,
    });
  });
});

describe('countCellsToZero', () => {
  it('cuenta celdas con valor que quedan en 0, de filas emparejadas y sin origen', () => {
    const PLAN2 = [
      ...PLAN,
      row({ id: 'r-extra-exp', name: 'Viajes', categoryId: 'ffff' }),
    ];
    const cells = new Map([
      [cellKey('r-food', 100, 'credit'), 777],
      [cellKey('r-food', 101, 'credit'), 5],
      [cellKey('r-extra-exp', 100, 'debit'), 800],
      [cellKey('r-extra-exp', 100, 'credit'), 30],
      [cellKey('r-rent', 100, 'debit'), 1],
    ]);
    const preview = buildPreloadPreview(SOURCE, PLAN2, {});
    const { changes } = buildPreloadChanges(
      preview,
      [100, 101],
      'replace',
      cells,
      newId,
      PLAN2
    );
    expect(countCellsToZero(changes)).toBe(4);
  });

  it('no cuenta cambios que dejan un valor distinto de 0 ni celdas ya vacías', () => {
    expect(
      countCellsToZero([
        { rowId: 'a', monthKey: 1, paymentType: 'debit', before: 5, after: 9 },
        { rowId: 'a', monthKey: 1, paymentType: 'credit', before: 0, after: 9 },
        { rowId: 'a', monthKey: 2, paymentType: 'debit', before: 5, after: 0 },
      ])
    ).toBe(1);
  });

  it('en Solo vacías nunca hay celdas que queden en 0', () => {
    const cells = new Map([[cellKey('r-food', 100, 'credit'), 777]]);
    const preview = buildPreloadPreview(SOURCE, PLAN, {});
    const { changes } = buildPreloadChanges(
      preview,
      [100],
      'fillEmpty',
      cells,
      newId,
      PLAN
    );
    expect(countCellsToZero(changes)).toBe(0);
  });
});

describe('buildMonthCopyChanges (otro mes del plan)', () => {
  const cells = new Map([
    [cellKey('a', 100, 'debit'), 10],
    [cellKey('a', 100, 'credit'), 4],
    [cellKey('b', 100, 'debit'), 20],
    [cellKey('b', 101, 'debit'), 3],
  ]);
  it('replace copia ambas subcolumnas de todas las filas, incluidas las ocultas', () => {
    const out = buildMonthCopyChanges(
      100,
      [100, 101, 102],
      ['a', 'b'],
      cells,
      'replace'
    );
    const change = (
      rowId: string,
      monthKey: number,
      paymentType: 'debit' | 'credit',
      before: number,
      after: number
    ) => ({ rowId, monthKey, paymentType, before, after });
    expect(out).toEqual([
      change('a', 101, 'debit', 0, 10),
      change('a', 101, 'credit', 0, 4),
      change('b', 101, 'debit', 3, 20),
      change('a', 102, 'debit', 0, 10),
      change('a', 102, 'credit', 0, 4),
      change('b', 102, 'debit', 0, 20),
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
    expect(out).toEqual([
      {
        rowId: 'a',
        monthKey: 101,
        paymentType: 'debit',
        before: 0,
        after: 10,
      },
      {
        rowId: 'a',
        monthKey: 101,
        paymentType: 'credit',
        before: 0,
        after: 4,
      },
    ]);
  });
});

describe('parsePreloadSource', () => {
  it('convierte montos decimales a centavos', () => {
    expect(
      parsePreloadSource({
        categories: [
          {
            categoryId: 'c',
            categoryName: 'A',
            debit: '1500.5',
            credit: '20',
          },
        ],
        incomes: [{ name: 'S', amount: '10' }],
      })
    ).toEqual({
      categories: [
        {
          categoryId: 'c',
          categoryName: 'A',
          amounts: { debit: 150050, credit: 2000 },
        },
      ],
      incomes: [{ name: 'S', amount: 1000 }],
    });
  });
});

it('countCellsToZero cuenta también los retiros que quedan en 0', () => {
  expect(
    countCellsToZero([
      { rowId: 's', monthKey: 1, paymentType: 'debit', before: -5, after: 0 },
    ])
  ).toBe(1);
});
