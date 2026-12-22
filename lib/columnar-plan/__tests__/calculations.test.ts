/**
 * @jest-environment node
 */
import { computePlanTotals, type PlanTotalsInput } from '../calculations';
import { cellKey } from '../cell-key';
import { toMonthKey, monthRange } from '../months';
import type { ColumnarRow } from '@/types/columnar-plan';

const row = (
  id: string,
  section: ColumnarRow['section'],
  extra: Partial<ColumnarRow> = {}
): ColumnarRow => ({
  id,
  section,
  name: id,
  categoryId: section === 'expense' ? `cat-${id}` : null,
  categoryDeleted: false,
  subgroupId: null,
  displayOrder: 0,
  isHidden: false,
  ...extra,
});

const pesos = (n: number) => n * 100;
const big = (n: number | string) => BigInt(n);

function build(
  start: number,
  count: number,
  rows: ColumnarRow[],
  fill: Record<string, number | ((mk: number) => number)>,
  initialBalance = 0,
  creditFill: Record<string, number | ((mk: number) => number)> = {}
): PlanTotalsInput {
  const cells = new Map<string, number>();
  const monthKeys = monthRange(start, count);
  for (const [rowId, v] of Object.entries(fill)) {
    for (const mk of monthKeys) {
      const amount = typeof v === 'function' ? v(mk) : v;
      if (amount !== 0) cells.set(cellKey(rowId, mk, 'debit'), amount);
    }
  }
  for (const [rowId, v] of Object.entries(creditFill)) {
    for (const mk of monthKeys) {
      const amount = typeof v === 'function' ? v(mk) : v;
      if (amount !== 0) cells.set(cellKey(rowId, mk, 'credit'), amount);
    }
  }
  return {
    monthKeys,
    rows,
    subgroups: [],
    cells,
    initialBalance,
  };
}

const JAN27 = toMonthKey(2027, 0);

describe('computePlanTotals — escenario US1', () => {
  const input = build(
    JAN27,
    12,
    [row('i', 'income'), row('g', 'expense'), row('s', 'saving')],
    { i: pesos(10_000_000), g: pesos(6_000_000), s: pesos(1_000_000) }
  );
  const t = computePlanTotals(input);
  const dec = JAN27 + 11;

  it('Neto 3.000.000 por mes', () => {
    for (const mk of input.monthKeys)
      expect(t.net[mk]).toBe(big(pesos(3_000_000)));
  });
  it('saldo y ahorro acumulados a diciembre', () => {
    expect(t.cumulativeBalance[dec]).toBe(big(pesos(36_000_000)));
    expect(t.cumulativeSavings[dec]).toBe(big(pesos(12_000_000)));
    expect(t.availablePlusSaved[dec]).toBe(big(pesos(48_000_000)));
  });
  it('subtotales por sección y totales de fila', () => {
    expect(t.bySection.income[JAN27]).toBe(big(pesos(10_000_000)));
    expect(t.rowTotal.i).toBe(big(pesos(120_000_000)));
    expect(t.rowTotal.income).toBe(big(pesos(120_000_000)));
    expect(t.rowAverage.i).toBe(big(pesos(10_000_000)));
    expect(t.yearTotals.g[2027]).toBe(big(pesos(72_000_000)));
  });
});

describe('computePlanTotals — saldo inicial y filas ocultas', () => {
  it('saldo inicial 2.000.000 con Neto −500.000 → 1.500.000', () => {
    const input = build(
      JAN27,
      1,
      [row('g', 'expense')],
      { g: pesos(500_000) },
      pesos(2_000_000)
    );
    const t = computePlanTotals(input);
    expect(t.net[JAN27]).toBe(big(-pesos(500_000)));
    expect(t.cumulativeBalance[JAN27]).toBe(big(pesos(1_500_000)));
  });

  it('las filas ocultas no suman', () => {
    const input = build(
      JAN27,
      2,
      [row('i', 'income'), row('h', 'expense', { isHidden: true })],
      { i: 1000, h: 400 }
    );
    const t = computePlanTotals(input);
    expect(t.bySection.expense[JAN27]).toBe(big(0));
    expect(t.net[JAN27]).toBe(big(1000));
    expect(t.rowTotal.i).toBe(big(2000));
  });
});

describe('computePlanTotals — subgrupos', () => {
  it('subtotal por subgrupo y por sección', () => {
    const input = build(
      JAN27,
      2,
      [
        row('a', 'expense', { subgroupId: 'sg1' }),
        row('b', 'expense', { subgroupId: 'sg1' }),
        row('c', 'expense'),
      ],
      { a: 100, b: 200, c: 400 }
    );
    input.subgroups = [{ id: 'sg1', name: 'Hogar', displayOrder: 0 }];
    const t = computePlanTotals(input);
    expect(t.bySubgroup.sg1[JAN27]).toBe(big(300));
    expect(t.bySection.expense[JAN27]).toBe(big(700));
    expect(t.rowTotal['subgroup:sg1']).toBe(big(600));
    expect(t.yearTotals['subgroup:sg1'][2027]).toBe(big(600));
  });
});

describe('computePlanTotals — promedio (FR-015a)', () => {
  it('promedio sobre todos los meses y redondeo alejándose de cero', () => {
    // Neto: −5, 0 → total −5, promedio −2,5 → −3
    const input = build(JAN27, 2, [row('g', 'expense')], {
      g: (mk) => (mk === JAN27 ? 5 : 0),
    });
    const t = computePlanTotals(input);
    expect(t.rowTotal.net).toBe(big(-5));
    expect(t.rowAverage.net).toBe(big(-3));
  });
  it('positivo: 5/2 → 3', () => {
    const input = build(JAN27, 2, [row('i', 'income')], {
      i: (mk) => (mk === JAN27 ? 5 : 0),
    });
    expect(computePlanTotals(input).rowAverage.i).toBe(big(3));
  });
});

describe('computePlanTotals — filas de saldo con años parciales', () => {
  // nov 2027 – feb 2028
  const start = toMonthKey(2027, 10);
  const input = build(
    start,
    4,
    [row('i', 'income'), row('s', 'saving')],
    { i: 1000, s: 100 },
    500
  );
  const t = computePlanTotals(input);

  it('Total anual = valor al cierre de cada año (en el plan)', () => {
    // netos: 900/mes. saldos: 1400, 2300, 3200, 4100
    expect(t.yearTotals.cumulative[2027]).toBe(big(2300));
    expect(t.yearTotals.cumulative[2028]).toBe(big(4100));
    expect(t.yearTotals.cumulativeSavings[2027]).toBe(big(200));
    expect(t.yearTotals.cumulativeSavings[2028]).toBe(big(400));
    expect(t.yearTotals.availablePlusSaved[2028]).toBe(big(4500));
  });
  it('Total = valor al último mes y Promedio = null', () => {
    expect(t.rowTotal.cumulative).toBe(big(4100));
    expect(t.rowTotal.cumulativeSavings).toBe(big(400));
    expect(t.rowTotal.availablePlusSaved).toBe(big(4500));
    expect(t.rowAverage.cumulative).toBeNull();
    expect(t.rowAverage.cumulativeSavings).toBeNull();
    expect(t.rowAverage.availablePlusSaved).toBeNull();
  });
  it('las filas de flujo suman', () => {
    expect(t.yearTotals.net[2027]).toBe(big(1800));
    expect(t.yearTotals.net[2028]).toBe(big(1800));
    expect(t.rowTotal.net).toBe(big(3600));
  });
});

describe('computePlanTotals — precisión', () => {
  it('200 filas × 120 meses de 999.999.999.999 sin pérdida', () => {
    const max = 99999999999900; // centavos
    const rows = Array.from({ length: 200 }, (_, i) => row(`r${i}`, 'income'));
    const fill: Record<string, number> = {};
    for (const r of rows) fill[r.id] = max;
    const input = build(JAN27, 120, rows, fill);
    const t = computePlanTotals(input);
    const expectedMonth = big(max) * big(200);
    expect(t.bySection.income[JAN27]).toBe(expectedMonth);
    expect(t.rowTotal.income).toBe(expectedMonth * big(120));
    expect(t.cumulativeBalance[JAN27 + 119]).toBe(expectedMonth * big(120));
  });
});

describe('computePlanTotals — firstNegativeMonthKey (SC-007)', () => {
  it('saldo inicial positivo que se agota', () => {
    const input = build(JAN27, 5, [row('g', 'expense')], { g: 400 }, 1000);
    // saldos: 600, 200, −200, −600, −1000
    expect(computePlanTotals(input).firstNegativeMonthKey).toBe(JAN27 + 2);
  });
  it('negativo desde el primer mes', () => {
    const input = build(JAN27, 3, [row('g', 'expense')], { g: 100 }, 0);
    expect(computePlanTotals(input).firstNegativeMonthKey).toBe(JAN27);
  });
  it('null si nunca es negativo', () => {
    const input = build(JAN27, 3, [row('i', 'income')], { i: 100 }, 0);
    expect(computePlanTotals(input).firstNegativeMonthKey).toBeNull();
  });
});

describe('computePlanTotals — débito y crédito', () => {
  const rows = [
    row('i', 'income'),
    row('a', 'expense', { subgroupId: 'sg1' }),
    row('b', 'expense', { subgroupId: 'sg1' }),
    row('c', 'expense'),
    row('s', 'saving'),
  ];
  const input = build(
    JAN27,
    2,
    rows,
    { i: 1000, a: 100, b: 50, c: 30, s: 20 },
    0,
    { a: 400, b: 200, c: 70 }
  );
  input.subgroups = [{ id: 'sg1', name: 'Hogar', displayOrder: 0 }];
  const t = computePlanTotals(input);
  const feb = JAN27 + 1;

  it('Neto y Saldo restan solo el débito: el crédito no los reduce', () => {
    // 1000 − (100 + 50 + 30) − 20 = 800 por mes
    expect(t.net[JAN27]).toBe(big(800));
    expect(t.net[feb]).toBe(big(800));
    expect(t.cumulativeBalance[JAN27]).toBe(big(800));
    expect(t.cumulativeBalance[feb]).toBe(big(1600));
    expect(t.availablePlusSaved[feb]).toBe(big(1640));
    expect(t.firstNegativeMonthKey).toBeNull();
  });

  it('un gasto solo a crédito no genera saldo negativo', () => {
    const only = build(JAN27, 2, [row('g', 'expense')], {}, 0, { g: 500 });
    const r = computePlanTotals(only);
    expect(r.net[JAN27]).toBe(big(0));
    expect(r.cumulativeBalance[feb]).toBe(big(0));
    expect(r.firstNegativeMonthKey).toBeNull();
    expect(r.bySection.expense[JAN27]).toBe(big(500));
  });

  it('la sección de gastos y el subgrupo mantienen el total y exponen cada tipo', () => {
    expect(t.bySection.expense[JAN27]).toBe(big(850));
    expect(t.expenseByPayment.debit[JAN27]).toBe(big(180));
    expect(t.expenseByPayment.credit[JAN27]).toBe(big(670));
    expect(t.bySubgroup.sg1[JAN27]).toBe(big(750));
    expect(t.bySubgroupByPayment.sg1.debit[JAN27]).toBe(big(150));
    expect(t.bySubgroupByPayment.sg1.credit[JAN27]).toBe(big(600));
  });

  it('totales anuales, totales y promedios por serie', () => {
    expect(t.yearTotals.a[2027]).toBe(big(1000));
    expect(t.yearTotals['a:debit'][2027]).toBe(big(200));
    expect(t.yearTotals['a:credit'][2027]).toBe(big(800));
    expect(t.rowTotal.a).toBe(big(1000));
    expect(t.rowTotal['a:debit']).toBe(big(200));
    expect(t.rowTotal['a:credit']).toBe(big(800));
    expect(t.rowAverage['a:debit']).toBe(big(100));
    expect(t.rowAverage['a:credit']).toBe(big(400));
    expect(t.rowTotal.expense).toBe(big(1700));
    expect(t.rowTotal['expense:debit']).toBe(big(360));
    expect(t.rowTotal['expense:credit']).toBe(big(1340));
    expect(t.yearTotals['subgroup:sg1'][2027]).toBe(big(1500));
    expect(t.rowTotal['subgroup:sg1:debit']).toBe(big(300));
    expect(t.rowTotal['subgroup:sg1:credit']).toBe(big(1200));
    expect(t.rowAverage['subgroup:sg1:credit']).toBe(big(600));
  });

  it('ingresos, ahorros y neto no tienen series por tipo de pago', () => {
    expect(t.rowTotal['i:debit']).toBeUndefined();
    expect(t.rowTotal['s:credit']).toBeUndefined();
    expect(t.rowTotal['net:debit']).toBeUndefined();
    expect(t.yearTotals['cumulative:credit']).toBeUndefined();
  });

  it('el promedio se redondea por serie y puede diferir 1 peso del total', () => {
    // 3 meses: débito 1 y crédito 1 en un solo mes → 1/3 y 1/3 redondean a 0,
    // mientras el total 2/3 redondea a 1.
    const one = build(
      JAN27,
      3,
      [row('g', 'expense')],
      { g: (mk) => (mk === JAN27 ? 1 : 0) },
      0,
      { g: (mk) => (mk === JAN27 ? 1 : 0) }
    );
    const r = computePlanTotals(one);
    expect(r.rowAverage['g:debit']).toBe(big(0));
    expect(r.rowAverage['g:credit']).toBe(big(0));
    expect(r.rowAverage.g).toBe(big(1));
  });

  it('las filas ocultas no suman a las series por tipo de pago', () => {
    const hidden = build(
      JAN27,
      1,
      [row('h', 'expense', { isHidden: true })],
      { h: 100 },
      0,
      { h: 200 }
    );
    const r = computePlanTotals(hidden);
    expect(r.expenseByPayment.debit[JAN27]).toBe(big(0));
    expect(r.expenseByPayment.credit[JAN27]).toBe(big(0));
    expect(r.rowTotal['h:credit']).toBe(big(200));
  });
});

describe('computePlanTotals — retiro de ahorro', () => {
  it('sube neto y saldo, baja el ahorro acumulado y no altera el total', () => {
    const plan = (marchSaving: number) =>
      computePlanTotals(
        build(
          JAN27,
          2,
          [row('g', 'expense'), row('s', 'saving')],
          {
            g: (mk) => (mk === JAN27 + 1 ? pesos(1_500_000) : 0),
            s: (mk) => (mk === JAN27 ? pesos(2_000_000) : marchSaving),
          },
          pesos(3_000_000)
        )
      );
    const before = plan(0);
    const after = plan(pesos(-500_000));
    const mk = JAN27 + 1;

    expect(before.net[mk]).toBe(big(pesos(-1_500_000)));
    expect(before.cumulativeBalance[mk]).toBe(big(pesos(-500_000)));
    expect(before.cumulativeSavings[mk]).toBe(big(pesos(2_000_000)));
    expect(before.availablePlusSaved[mk]).toBe(big(pesos(1_500_000)));

    expect(after.net[mk]).toBe(big(pesos(-1_000_000)));
    expect(after.cumulativeBalance[mk]).toBe(big(0));
    expect(after.cumulativeSavings[mk]).toBe(big(pesos(1_500_000)));
    expect(after.availablePlusSaved[mk]).toBe(big(pesos(1_500_000)));
    expect(after.firstNegativeMonthKey).toBeNull();
  });
});

describe('computePlanTotals — saldo inicial de ahorros', () => {
  it('suma al ahorro acumulado desde el primer mes sin tocar neto ni saldo', () => {
    const plan = (rows: ColumnarRow[]) =>
      computePlanTotals(
        build(
          JAN27,
          2,
          [row('i', 'income'), ...rows],
          { i: pesos(1_000_000), s: pesos(200_000) },
          pesos(500_000)
        )
      );
    const before = plan([row('s', 'saving'), row('s2', 'saving')]);
    const after = plan([
      row('s', 'saving', { initialBalance: '3000000.50' }),
      row('s2', 'saving', { initialBalance: '1000000.00' }),
      row('h', 'saving', { initialBalance: '9000000.00', isHidden: true }),
    ]);
    const feb = JAN27 + 1;

    expect(after.cumulativeSavings).toEqual({
      [JAN27]: big(pesos(4_200_000) + 50),
      [feb]: big(pesos(4_400_000) + 50),
    });
    expect(after.availablePlusSaved).toEqual({
      [JAN27]: big(pesos(5_500_000) + 50),
      [feb]: big(pesos(6_500_000) + 50),
    });
    expect(after.rowTotal.cumulativeSavings).toBe(big(pesos(4_400_000) + 50));
    expect(after.net).toEqual(before.net);
    expect(after.cumulativeBalance).toEqual(before.cumulativeBalance);
    expect(after.bySection).toEqual(before.bySection);
    expect(after.rowTotal.s).toBe(before.rowTotal.s);
  });
});
