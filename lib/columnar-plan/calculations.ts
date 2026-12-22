import type {
  ColumnarRow,
  ColumnarSubgroup,
  MonthKey,
  PlanSection,
} from '@/types/columnar-plan';
import { cellKey, PAYMENT_TYPES } from './cell-key';
import { balanceToCents } from './money';
import { fromMonthKey } from './months';

export interface PlanTotalsInput {
  monthKeys: MonthKey[];
  rows: ColumnarRow[];
  subgroups: ColumnarSubgroup[];
  /** `cellKey(rowId, monthKey, paymentType)` → centavos; ausencia = 0 */
  cells: Map<string, number>;
  initialBalance: number | bigint;
}

type ByMonth = Record<MonthKey, bigint>;
type ByPayment = { debit: ByMonth; credit: ByMonth };

export interface PlanTotals {
  /** `expense` es el total (débito + crédito). */
  bySection: Record<PlanSection, ByMonth>;
  /** Total (débito + crédito) por subgrupo. */
  bySubgroup: Record<string, ByMonth>;
  expenseByPayment: ByPayment;
  bySubgroupByPayment: Record<string, ByPayment>;
  /** Neto = ingresos − gastos en débito − ahorros; el crédito no lo reduce. */
  net: ByMonth;
  cumulativeBalance: ByMonth;
  cumulativeSavings: ByMonth;
  availablePlusSaved: ByMonth;
  /**
   * id de fila o agregado (`income`, `subgroup:<id>`, `net`, `cumulative`…) →
   * año → total. Las filas de gasto, `subgroup:<id>` y `expense` suman además
   * `"<id>:debit"` y `"<id>:credit"`.
   */
  yearTotals: Record<string, Record<number, bigint>>;
  rowTotal: Record<string, bigint>;
  /** null en filas de saldo (FR-015a); redondeado alejándose de cero */
  rowAverage: Record<string, bigint | null>;
  firstNegativeMonthKey: MonthKey | null;
}

const ZERO = BigInt(0);
const TWO = BigInt(2);

const emptyByPayment = (): ByPayment => ({ debit: {}, credit: {} });

function averageAwayFromZero(total: bigint, n: number): bigint {
  const d = BigInt(n);
  const q = total / d;
  const r = total % d;
  const absR = r < ZERO ? -r : r;
  if (absR * TWO < d) return q;
  return total < ZERO ? q - BigInt(1) : q + BigInt(1);
}

export function computePlanTotals(input: PlanTotalsInput): PlanTotals {
  const { monthKeys, rows, cells } = input;
  const n = monthKeys.length;

  const bySection: PlanTotals['bySection'] = {
    income: {},
    expense: {},
    saving: {},
  };
  const bySubgroup: PlanTotals['bySubgroup'] = {};
  const bySubgroupByPayment: PlanTotals['bySubgroupByPayment'] = {};
  const expenseByPayment = emptyByPayment();
  for (const sg of input.subgroups) {
    bySubgroup[sg.id] = {};
    bySubgroupByPayment[sg.id] = emptyByPayment();
  }
  const net: ByMonth = {};
  const cumulativeBalance: ByMonth = {};
  const cumulativeSavings: ByMonth = {};
  const availablePlusSaved: ByMonth = {};

  const yearTotals: PlanTotals['yearTotals'] = {};
  const rowTotal: PlanTotals['rowTotal'] = {};
  const rowAverage: PlanTotals['rowAverage'] = {};

  for (const mk of monthKeys) {
    bySection.income[mk] = ZERO;
    bySection.expense[mk] = ZERO;
    bySection.saving[mk] = ZERO;
    expenseByPayment.debit[mk] = ZERO;
    expenseByPayment.credit[mk] = ZERO;
    for (const id of Object.keys(bySubgroup)) {
      bySubgroup[id][mk] = ZERO;
      bySubgroupByPayment[id].debit[mk] = ZERO;
      bySubgroupByPayment[id].credit[mk] = ZERO;
    }
  }

  // Filas: total, años y agregados por sección/subgrupo (solo visibles).
  for (const row of rows) {
    const years: Record<number, bigint> = {};
    const yearsByPayment = { debit: {}, credit: {} } as Record<
      'debit' | 'credit',
      Record<number, bigint>
    >;
    const totalByPayment = { debit: ZERO, credit: ZERO };
    let total = ZERO;
    for (const mk of monthKeys) {
      const year = fromMonthKey(mk).year;
      for (const pt of PAYMENT_TYPES) {
        const cents = cells.get(cellKey(row.id, mk, pt));
        if (!cents) continue;
        const v = BigInt(cents);
        total += v;
        years[year] = (years[year] ?? ZERO) + v;
        totalByPayment[pt] += v;
        yearsByPayment[pt][year] = (yearsByPayment[pt][year] ?? ZERO) + v;
        if (!row.isHidden) {
          bySection[row.section][mk] += v;
          if (row.section === 'expense') {
            expenseByPayment[pt][mk] += v;
            if (row.subgroupId && bySubgroup[row.subgroupId]) {
              bySubgroup[row.subgroupId][mk] += v;
              bySubgroupByPayment[row.subgroupId][pt][mk] += v;
            }
          }
        }
      }
    }
    yearTotals[row.id] = years;
    rowTotal[row.id] = total;
    rowAverage[row.id] = n > 0 ? averageAwayFromZero(total, n) : ZERO;
    if (row.section === 'expense') {
      for (const pt of PAYMENT_TYPES) {
        const id = `${row.id}:${pt}`;
        yearTotals[id] = yearsByPayment[pt];
        rowTotal[id] = totalByPayment[pt];
        rowAverage[id] =
          n > 0 ? averageAwayFromZero(totalByPayment[pt], n) : ZERO;
      }
    }
  }

  // Netos y acumulados.
  let balance = BigInt(input.initialBalance);
  // Lo ahorrado antes del plan arranca el acumulado sin pasar por el Neto.
  let savings = ZERO;
  for (const row of rows) {
    if (row.section === 'saving' && !row.isHidden) {
      savings += BigInt(balanceToCents(row.initialBalance));
    }
  }
  let firstNegativeMonthKey: MonthKey | null = null;
  for (const mk of monthKeys) {
    const monthNet =
      bySection.income[mk] - expenseByPayment.debit[mk] - bySection.saving[mk];
    net[mk] = monthNet;
    balance += monthNet;
    savings += bySection.saving[mk];
    cumulativeBalance[mk] = balance;
    cumulativeSavings[mk] = savings;
    availablePlusSaved[mk] = balance + savings;
    if (firstNegativeMonthKey === null && balance < ZERO) {
      firstNegativeMonthKey = mk;
    }
  }

  // Agregados de flujo: suma por año, total y promedio.
  const flow: [string, ByMonth][] = [
    ['income', bySection.income],
    ['expense', bySection.expense],
    ['saving', bySection.saving],
    ['net', net],
    ...Object.keys(bySubgroup).map((id): [string, ByMonth] => [
      `subgroup:${id}`,
      bySubgroup[id],
    ]),
  ];
  const addSeries = (id: string, series: ByMonth) => {
    const years: Record<number, bigint> = {};
    let total = ZERO;
    for (const mk of monthKeys) {
      const v = series[mk];
      total += v;
      const year = fromMonthKey(mk).year;
      years[year] = (years[year] ?? ZERO) + v;
    }
    yearTotals[id] = years;
    rowTotal[id] = total;
    rowAverage[id] = n > 0 ? averageAwayFromZero(total, n) : ZERO;
  };
  for (const [id, series] of flow) addSeries(id, series);
  for (const pt of PAYMENT_TYPES) {
    addSeries(`expense:${pt}`, expenseByPayment[pt]);
    for (const id of Object.keys(bySubgroupByPayment)) {
      addSeries(`subgroup:${id}:${pt}`, bySubgroupByPayment[id][pt]);
    }
  }

  // Filas de saldo: valor al cierre; sin promedio (FR-015a).
  const balances: [string, ByMonth][] = [
    ['cumulative', cumulativeBalance],
    ['cumulativeSavings', cumulativeSavings],
    ['availablePlusSaved', availablePlusSaved],
  ];
  for (const [id, series] of balances) {
    const years: Record<number, bigint> = {};
    for (const mk of monthKeys) years[fromMonthKey(mk).year] = series[mk];
    yearTotals[id] = years;
    rowTotal[id] = n > 0 ? series[monthKeys[n - 1]] : ZERO;
    rowAverage[id] = null;
  }

  return {
    bySection,
    bySubgroup,
    expenseByPayment,
    bySubgroupByPayment,
    net,
    cumulativeBalance,
    cumulativeSavings,
    availablePlusSaved,
    yearTotals,
    rowTotal,
    rowAverage,
    firstNegativeMonthKey,
  };
}
