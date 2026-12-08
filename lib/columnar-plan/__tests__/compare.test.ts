import { buildComparison, type ActualsResponse } from '../compare';

const CAT = 'cat-1';
const JAN = 2026 * 12;
const FEB = JAN + 1;
const key = (cat: string, mk: number) => `${cat}:${mk}`;

describe('buildComparison', () => {
  const actuals: ActualsResponse = {
    months: [
      {
        monthKey: JAN,
        periodId: 'p1',
        incomeTotal: '9800000',
        categories: [{ categoryId: CAT, budget: '1500000', spent: '1480000' }],
      },
    ],
    warnings: [],
  };

  it('devuelve real y diferencia simulado − real por categoría y mes', () => {
    const cmp = buildComparison(actuals, {
      categoryRowIds: new Map([[CAT, 'row-1']]),
      cells: new Map([[key('row-1', JAN), 1600000_00]]),
    });
    expect(cmp.byRowMonth.get(key('row-1', JAN))).toEqual({
      budget: 1500000_00,
      spent: 1480000_00,
      diff: 100000_00,
    });
  });

  it('mes sin periodo: no hay entrada (solo simulado, sin error)', () => {
    const cmp = buildComparison(actuals, {
      categoryRowIds: new Map([[CAT, 'row-1']]),
      cells: new Map([[key('row-1', FEB), 500_00]]),
    });
    expect(cmp.byRowMonth.has(key('row-1', FEB))).toBe(false);
    expect(cmp.incomeByMonth.has(FEB)).toBe(false);
  });

  it('categoría sin dato real en un mes con periodo → 0 real', () => {
    const cmp = buildComparison(
      {
        months: [
          { monthKey: JAN, periodId: 'p1', incomeTotal: '0', categories: [] },
        ],
        warnings: [],
      },
      {
        categoryRowIds: new Map([[CAT, 'row-1']]),
        cells: new Map([[key('row-1', JAN), 100_00]]),
      }
    );
    expect(cmp.byRowMonth.get(key('row-1', JAN))).toEqual({
      budget: 0,
      spent: 0,
      diff: 100_00,
    });
  });

  it('ignora categorías reales que no son fila del plan', () => {
    const cmp = buildComparison(actuals, {
      categoryRowIds: new Map(),
      cells: new Map(),
    });
    expect(cmp.byRowMonth.size).toBe(0);
  });

  it('ingreso real por mes en centavos', () => {
    const cmp = buildComparison(actuals, {
      categoryRowIds: new Map(),
      cells: new Map(),
    });
    expect(cmp.incomeByMonth.get(JAN)).toBe(9800000_00);
  });
});
