import { computePlanTotals } from '../calculations';
import { cellKey } from '../cell-key';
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

const R = 300_000_00;
const C = 20_000_00;
const F = 50_00;
const S = 100_000_00;
const I = 1_000_000_00;
const INITIAL = 2_000_000_00;

function cells() {
  const m = new Map<string, number>();
  for (const mk of MONTHS) {
    m.set(cellKey(INCOME, mk, 'debit'), I);
    m.set(cellKey(RENT, mk, 'debit'), R);
    m.set(cellKey(HIDDEN, mk, 'debit'), 999_00);
    m.set(cellKey(SAVE, mk, 'debit'), S);
  }
  m.set(cellKey(RENT, MONTHS[2], 'credit'), C);
  m.set(cellKey(FOOD, MONTHS[1], 'credit'), F);
  return m;
}

const build = (over = {}) =>
  buildExportModel({
    planName: 'Plan',
    monthKeys: MONTHS,
    rows: ROWS,
    subgroups: SUBGROUPS,
    cells: cells(),
    initialBalanceCents: INITIAL,
    ...over,
  });

const find = (rows: ExportRow[], label: string) =>
  rows.find((r) => r.label === label)!;

const N = null;
const B = (n: number) => BigInt(n);
type Triple = [bigint | null, bigint | null, bigint | null];

/** Promedio de tres meses, redondeado alejándose de cero (valores positivos). */
const avg3 = (v: number) => B(Math.round(v / 3));

/** Valores por columna hoja: dic, Total 2027, ene, feb, Total 2028, Total, Promedio. */
const flat = (...groups: Triple[]) => groups.flat();
/** Fila sin subcolumnas: solo el Total de cada grupo. */
const totalOnly = (
  dic: number,
  y27: number,
  ene: number,
  feb: number,
  y28: number,
  total: number,
  average: number | null
) =>
  flat(
    [N, N, B(dic)],
    [N, N, B(y27)],
    [N, N, B(ene)],
    [N, N, B(feb)],
    [N, N, B(y28)],
    [N, N, B(total)],
    [N, N, average === null ? N : B(average)]
  );

describe('buildExportModel', () => {
  it('columnas: Débito, Crédito y Total por mes y por año', () => {
    const m = build();
    expect(m.columns).toEqual([
      ...(['debit', 'credit', 'total'] as const).map((slot, i) => ({
        kind: 'month',
        monthKey: MONTHS[0],
        slot,
        label: `dic 2027 ${['Débito', 'Crédito', 'Total'][i]}`,
      })),
      ...(['debit', 'credit', 'total'] as const).map((slot, i) => ({
        kind: 'year',
        year: 2027,
        slot,
        label: `Total 2027 ${['Débito', 'Crédito', 'Total'][i]}`,
      })),
      ...(['debit', 'credit', 'total'] as const).map((slot, i) => ({
        kind: 'month',
        monthKey: MONTHS[1],
        slot,
        label: `ene 2028 ${['Débito', 'Crédito', 'Total'][i]}`,
      })),
      ...(['debit', 'credit', 'total'] as const).map((slot, i) => ({
        kind: 'month',
        monthKey: MONTHS[2],
        slot,
        label: `feb 2028 ${['Débito', 'Crédito', 'Total'][i]}`,
      })),
      ...(['debit', 'credit', 'total'] as const).map((slot, i) => ({
        kind: 'year',
        year: 2028,
        slot,
        label: `Total 2028 ${['Débito', 'Crédito', 'Total'][i]}`,
      })),
      ...(['debit', 'credit', 'total'] as const).map((slot, i) => ({
        kind: 'total',
        slot,
        label: `Total ${['Débito', 'Crédito', 'Total'][i]}`,
      })),
      ...(['debit', 'credit', 'total'] as const).map((slot, i) => ({
        kind: 'average',
        slot,
        label: `Promedio ${['Débito', 'Crédito', 'Total'][i]}`,
      })),
    ]);
    expect(m.headers).toEqual([
      'Concepto',
      'dic 2027 Débito',
      'dic 2027 Crédito',
      'dic 2027 Total',
      'Total 2027 Débito',
      'Total 2027 Crédito',
      'Total 2027 Total',
      'ene 2028 Débito',
      'ene 2028 Crédito',
      'ene 2028 Total',
      'feb 2028 Débito',
      'feb 2028 Crédito',
      'feb 2028 Total',
      'Total 2028 Débito',
      'Total 2028 Crédito',
      'Total 2028 Total',
      'Total Débito',
      'Total Crédito',
      'Total Total',
      'Promedio Débito',
      'Promedio Crédito',
      'Promedio Total',
    ]);
  });

  it('modelo completo: etiquetas, tipos y valores de cada fila', () => {
    expect(build().rows).toEqual([
      {
        kind: 'initial',
        label: 'Saldo inicial (antes de dic 2027)',
        values: [N, N, B(INITIAL), ...Array(18).fill(N)],
      },
      {
        kind: 'section',
        label: 'Ingresos',
        values: totalOnly(I, I, I, I, 2 * I, 3 * I, I),
      },
      {
        kind: 'row',
        label: 'Salario',
        values: totalOnly(I, I, I, I, 2 * I, 3 * I, I),
      },
      {
        kind: 'section',
        label: 'Gastos',
        values: flat(
          [B(R), B(0), B(R)],
          [B(R), B(0), B(R)],
          [B(R), B(F), B(R + F)],
          [B(R), B(C), B(R + C)],
          [B(2 * R), B(F + C), B(2 * R + F + C)],
          [B(3 * R), B(F + C), B(3 * R + F + C)],
          [B(R), avg3(F + C), avg3(3 * R + F + C)]
        ),
      },
      {
        kind: 'subgroup',
        label: 'Vivienda',
        values: flat(
          [B(R), B(0), B(R)],
          [B(R), B(0), B(R)],
          [B(R), B(0), B(R)],
          [B(R), B(C), B(R + C)],
          [B(2 * R), B(C), B(2 * R + C)],
          [B(3 * R), B(C), B(3 * R + C)],
          [B(R), avg3(C), avg3(3 * R + C)]
        ),
      },
      {
        kind: 'row',
        label: 'Arriendo',
        values: flat(
          [B(R), N, B(R)],
          [B(R), B(0), B(R)],
          [B(R), N, B(R)],
          [B(R), B(C), B(R + C)],
          [B(2 * R), B(C), B(2 * R + C)],
          [B(3 * R), B(C), B(3 * R + C)],
          [B(R), avg3(C), avg3(3 * R + C)]
        ),
      },
      {
        kind: 'row',
        label: 'Mercado',
        values: flat(
          [N, N, N],
          [B(0), B(0), B(0)],
          [N, B(F), B(F)],
          [N, N, N],
          [B(0), B(F), B(F)],
          [B(0), B(F), B(F)],
          [B(0), avg3(F), avg3(F)]
        ),
      },
      {
        kind: 'section',
        label: 'Ahorros',
        values: totalOnly(S, S, S, S, 2 * S, 3 * S, S),
      },
      {
        kind: 'row',
        label: 'Fondo',
        values: totalOnly(S, S, S, S, 2 * S, 3 * S, S),
      },
      {
        kind: 'footer',
        label: 'Neto del mes',
        values: totalOnly(
          I - R - S,
          I - R - S,
          I - R - S,
          I - R - S,
          2 * (I - R - S),
          3 * (I - R - S),
          I - R - S
        ),
      },
      {
        kind: 'footer',
        label: 'Saldo acumulado',
        values: totalOnly(
          INITIAL + (I - R - S),
          INITIAL + (I - R - S),
          INITIAL + 2 * (I - R - S),
          INITIAL + 3 * (I - R - S),
          INITIAL + 3 * (I - R - S),
          INITIAL + 3 * (I - R - S),
          null
        ),
      },
      {
        kind: 'footer',
        label: 'Ahorro acumulado',
        values: totalOnly(S, S, 2 * S, 3 * S, 3 * S, 3 * S, null),
      },
      {
        kind: 'footer',
        label: 'Total disponible + ahorrado',
        values: totalOnly(
          INITIAL + (I - R - S) + S,
          INITIAL + (I - R - S) + S,
          INITIAL + 2 * (I - R - S) + 2 * S,
          INITIAL + 3 * (I - R - S) + 3 * S,
          INITIAL + 3 * (I - R - S) + 3 * S,
          INITIAL + 3 * (I - R - S) + 3 * S,
          null
        ),
      },
    ]);
  });

  it('las filas de gasto salen divididas; ingresos y ahorros solo con Total', () => {
    const rows = build().rows;
    const debitOrCredit = (r: ExportRow) =>
      r.values.filter((_, i) => i % 3 !== 2);
    expect(debitOrCredit(find(rows, 'Salario')).every((v) => v === null)).toBe(
      true
    );
    expect(debitOrCredit(find(rows, 'Fondo')).every((v) => v === null)).toBe(
      true
    );
    expect(debitOrCredit(find(rows, 'Arriendo'))[0]).toBe(B(R));
  });

  it('omite filas ocultas y mantiene el orden de secciones y subgrupos', () => {
    expect(build().rows.map((r) => r.label)).toEqual([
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

  it('agrega una fila por cada saldo inicial de ahorro visible distinto de 0', () => {
    const rows = [
      ...ROWS.map((r) =>
        r.id === SAVE ? { ...r, initialBalance: '750.00' } : r
      ),
      row({ id: 's2', section: 'saving', name: 'Viaje', initialBalance: '0' }),
      row({
        id: 's3',
        section: 'saving',
        name: 'Oculto',
        initialBalance: '10',
        isHidden: true,
      }),
    ];
    const out = build({ rows }).rows;
    expect(out.filter((r) => r.kind === 'initial')).toEqual([
      {
        kind: 'initial',
        label: 'Saldo inicial (antes de dic 2027)',
        values: [N, N, B(INITIAL), ...Array(18).fill(N)],
      },
      {
        kind: 'initial',
        label: 'Saldo inicial de Fondo (antes de dic 2027)',
        values: [N, N, B(750_00), ...Array(18).fill(N)],
      },
    ]);
    expect(find(out, 'Ahorro acumulado').values[2]).toBe(B(S + 750_00));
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
    expect(m.columns).toHaveLength(21);
  });

  it('el neto exportado coincide con computePlanTotals (el crédito no lo reduce)', () => {
    const t = computePlanTotals({
      monthKeys: MONTHS,
      rows: ROWS,
      subgroups: SUBGROUPS,
      cells: cells(),
      initialBalance: INITIAL,
    });
    const net = find(build().rows, 'Neto del mes');
    expect(net.values[11]).toBe(t.net[MONTHS[2]]);
    expect(net.values[14]).toBe(t.yearTotals.net[2028]);
    const expense = find(build().rows, 'Gastos');
    expect(expense.values[9]).toBe(t.expenseByPayment.debit[MONTHS[2]]);
    expect(expense.values[10]).toBe(t.expenseByPayment.credit[MONTHS[2]]);
    expect(expense.values[11]).toBe(t.bySection.expense[MONTHS[2]]);
    expect(expense.values.slice(15)).toEqual([
      t.rowTotal['expense:debit'],
      t.rowTotal['expense:credit'],
      t.rowTotal.expense,
      t.rowAverage['expense:debit'],
      t.rowAverage['expense:credit'],
      t.rowAverage.expense,
    ]);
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
