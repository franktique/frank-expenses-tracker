import { buildComparison, type ActualsResponse } from '../compare';

const CAT = 'cat-1';
const JAN = 2026 * 12;
const FEB = JAN + 1;
const slotKey = (row: string, mk: number, slot: string) =>
  `${row}:${mk}:${slot}`;

describe('buildComparison', () => {
  const actuals: ActualsResponse = {
    months: [
      {
        monthKey: JAN,
        periodId: 'p1',
        incomeTotal: '9800000',
        categories: [
          {
            categoryId: CAT,
            budgetDebit: '1000000',
            budgetCredit: '500000',
            spentDebit: '900000',
            spentCredit: '580000',
          },
        ],
      },
    ],
    warnings: [],
  };

  const simulated = new Map([
    [slotKey('row-1', JAN, 'debit'), 1_100_000_00],
    [slotKey('row-1', JAN, 'credit'), 450_000_00],
  ]);

  it('devuelve real y diferencia por subcolumna y total', () => {
    const cmp = buildComparison(actuals, {
      categoryRowIds: new Map([[CAT, 'row-1']]),
      cells: simulated,
    });
    expect(Object.fromEntries(cmp.byCell)).toEqual({
      [slotKey('row-1', JAN, 'debit')]: {
        budget: 1_000_000_00,
        spent: 900_000_00,
        diff: 100_000_00,
      },
      [slotKey('row-1', JAN, 'credit')]: {
        budget: 500_000_00,
        spent: 580_000_00,
        diff: -50_000_00,
      },
      [slotKey('row-1', JAN, 'total')]: {
        budget: 1_500_000_00,
        spent: 1_480_000_00,
        diff: 50_000_00,
      },
    });
  });

  it('mes sin periodo: no hay entrada (solo simulado, sin error)', () => {
    const cmp = buildComparison(actuals, {
      categoryRowIds: new Map([[CAT, 'row-1']]),
      cells: new Map([[slotKey('row-1', FEB, 'debit'), 500_00]]),
    });
    expect(cmp.byCell.has(slotKey('row-1', FEB, 'debit'))).toBe(false);
    expect(cmp.byCell.has(slotKey('row-1', FEB, 'total'))).toBe(false);
    expect(cmp.incomeByMonth.has(FEB)).toBe(false);
  });

  it('categoría sin dato real en un mes con periodo → 0 real en cada subcolumna', () => {
    const cmp = buildComparison(
      {
        months: [
          { monthKey: JAN, periodId: 'p1', incomeTotal: '0', categories: [] },
        ],
        warnings: [],
      },
      {
        categoryRowIds: new Map([[CAT, 'row-1']]),
        cells: new Map([[slotKey('row-1', JAN, 'credit'), 100_00]]),
      }
    );
    expect(Object.fromEntries(cmp.byCell)).toEqual({
      [slotKey('row-1', JAN, 'debit')]: { budget: 0, spent: 0, diff: 0 },
      [slotKey('row-1', JAN, 'credit')]: { budget: 0, spent: 0, diff: 100_00 },
      [slotKey('row-1', JAN, 'total')]: { budget: 0, spent: 0, diff: 100_00 },
    });
  });

  it('ignora categorías reales que no son fila del plan', () => {
    const cmp = buildComparison(actuals, {
      categoryRowIds: new Map(),
      cells: new Map(),
    });
    expect(cmp.byCell.size).toBe(0);
  });

  it('ingreso real por mes en centavos', () => {
    const cmp = buildComparison(actuals, {
      categoryRowIds: new Map(),
      cells: new Map(),
    });
    expect(cmp.incomeByMonth.get(JAN)).toBe(9800000_00);
  });
});
