import { computePlanTotals } from '../calculations';
import { buildExportModel, type ExportRow } from '../export-model';
import { monthRange, toMonthKey } from '../months';
import type { ColumnarRow, ColumnarSubgroup } from '@/types/columnar-plan';

const INCOME = 'i1';
const RENT = 'e1';
const FOOD = 'e2';
const HIDDEN = 'e3';
const SAVE = 's1';
const SG = 'sg1';

const row = (over: Partial<ColumnarRow> & { id: string }): ColumnarRow => ({
  section: 'expense',
  name: over.id,
  categoryId: null,
  categoryDeleted: false,
  subgroupId: null,
  displayOrder: 0,
  isHidden: false,
  ...over,
});

const ROWS: ColumnarRow[] = [
  row({ id: INCOME, section: 'income', name: 'Salario' }),
  row({ id: RENT, name: 'Arriendo', subgroupId: SG, displayOrder: 0 }),
  row({ id: FOOD, name: 'Mercado', displayOrder: 1 }),
  row({ id: HIDDEN, name: 'Oculta', displayOrder: 2, isHidden: true }),
  row({ id: SAVE, section: 'saving', name: 'Fondo' }),
];
const SUBGROUPS: ColumnarSubgroup[] = [
  { id: SG, name: 'Vivienda', displayOrder: 0 },
];

// Dic 2027, ene–feb 2028 → dos años (el primero parcial)
const START = toMonthKey(2027, 11);
const MONTHS = monthRange(START, 3);

function cells() {
  const m = new Map<string, number>();
  for (const mk of MONTHS) {
    m.set(`${INCOME}:${mk}`, 1_000_000_00);
    m.set(`${RENT}:${mk}`, 300_000_00);
    m.set(`${HIDDEN}:${mk}`, 999_00);
    m.set(`${SAVE}:${mk}`, 100_000_00);
  }
  m.set(`${FOOD}:${MONTHS[1]}`, 50_00);
  return m;
}

const build = (over = {}) =>
  buildExportModel({
    planName: 'Plan',
    monthKeys: MONTHS,
    rows: ROWS,
    subgroups: SUBGROUPS,
    cells: cells(),
    initialBalanceCents: 2_000_000_00,
    ...over,
  });

const find = (rows: ExportRow[], label: string) =>
  rows.find((r) => r.label === label)!;

describe('buildExportModel', () => {
  it('columnas: meses de cada año seguidos de su "Total <año>"', () => {
    const m = build();
    expect(m.columns.map((c) => c.label)).toEqual([
      'dic 2027',
      'Total 2027',
      'ene 2028',
      'feb 2028',
      'Total 2028',
    ]);
    expect(m.headers).toEqual([
      'Concepto',
      'dic 2027',
      'Total 2027',
      'ene 2028',
      'feb 2028',
      'Total 2028',
      'Total',
      'Promedio',
    ]);
  });

  it('Saldo inicial: valor solo en el primer mes; el resto vacío, no 0', () => {
    const initial = find(build().rows, 'Saldo inicial (antes de dic 2027)');
    expect(initial.values[0]).toBe(BigInt(2_000_000_00));
    expect(initial.values.slice(1).every((v) => v === null)).toBe(true);
    expect(initial.total).toBeNull();
    expect(initial.average).toBeNull();
    expect(build().rows[0].label).toBe('Saldo inicial (antes de dic 2027)');
  });

  it('incluye subtotales de sección y de subgrupo, y omite filas ocultas', () => {
    const labels = build().rows.map((r) => r.label);
    expect(labels).toEqual([
      'Saldo inicial (antes de dic 2027)',
      'Ingresos',
      'Salario',
      'Gastos',
      'Vivienda',
      'Arriendo',
      'Mercado',
      'Ahorros',
      'Fondo',
      'Neto del mes',
      'Saldo acumulado',
      'Ahorro acumulado',
      'Total disponible + ahorrado',
    ]);
  });

  it('ignora el colapso: todo expandido, subgrupos incluidos', () => {
    const m = buildExportModel({
      planName: 'Plan',
      monthKeys: MONTHS,
      rows: ROWS,
      subgroups: SUBGROUPS,
      cells: cells(),
      initialBalanceCents: 0,
      // @ts-expect-error el modelo no acepta viewState; se ignora a propósito
      viewState: {
        collapsedSections: ['expense'],
        collapsedSubgroupIds: [SG],
        collapsedYears: [2028],
      },
    });
    const labels = m.rows.map((r) => r.label);
    expect(labels).toContain('Arriendo');
    expect(labels).toContain('Mercado');
    expect(m.columns).toHaveLength(5);
  });

  it('celdas de fila sin valor quedan vacías; los totales son números', () => {
    const food = find(build().rows, 'Mercado');
    expect(food.values[0]).toBeNull();
    expect(food.values[1]).toBe(BigInt(0)); // total 2027
    expect(food.values[2]).toBe(BigInt(50_00));
    expect(food.total).toBe(BigInt(50_00));
  });

  it('los totales coinciden con computePlanTotals (incluye FR-015a)', () => {
    const c = cells();
    const t = computePlanTotals({
      monthKeys: MONTHS,
      rows: ROWS,
      subgroups: SUBGROUPS,
      cells: c,
      initialBalance: 2_000_000_00,
    });
    const rows = build().rows;
    const month = (r: ExportRow, i: number) => r.values[i];

    const income = find(rows, 'Ingresos');
    expect(month(income, 0)).toBe(t.bySection.income[MONTHS[0]]);
    expect(income.total).toBe(t.rowTotal.income);
    expect(income.average).toBe(t.rowAverage.income);
    expect(income.values[1]).toBe(t.yearTotals.income[2027]);

    const sg = find(rows, 'Vivienda');
    expect(sg.total).toBe(t.rowTotal[`subgroup:${SG}`]);

    const net = find(rows, 'Neto del mes');
    expect(month(net, 2)).toBe(t.net[MONTHS[1]]);
    expect(net.average).toBe(t.rowAverage.net);

    for (const [label, id, series] of [
      ['Saldo acumulado', 'cumulative', t.cumulativeBalance],
      ['Ahorro acumulado', 'cumulativeSavings', t.cumulativeSavings],
      [
        'Total disponible + ahorrado',
        'availablePlusSaved',
        t.availablePlusSaved,
      ],
    ] as const) {
      const r = find(rows, label);
      expect(month(r, 0)).toBe(series[MONTHS[0]]);
      // Valor al cierre, no suma; sin promedio
      expect(r.total).toBe(series[MONTHS[2]]);
      expect(r.values[1]).toBe(t.yearTotals[id][2027]);
      expect(r.values[4]).toBe(t.yearTotals[id][2028]);
      expect(r.average).toBeNull();
    }
  });

  it('no incluye la vista "Comparar con real"', () => {
    const json = JSON.stringify(
      build()
        .rows.map((r) => r.label)
        .concat(build().headers)
    );
    expect(json).not.toMatch(/real|Real/);
  });
});
