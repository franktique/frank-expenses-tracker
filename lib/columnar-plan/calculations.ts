import type {
  ColumnarRow,
  ColumnarSubgroup,
  MonthKey,
  PlanSection,
} from '@/types/columnar-plan';
import { fromMonthKey } from './months';

export interface PlanTotalsInput {
  monthKeys: MonthKey[];
  rows: ColumnarRow[];
  subgroups: ColumnarSubgroup[];
  /** `${rowId}:${monthKey}` → centavos; ausencia = 0 */
  cells: Map<string, number>;
  initialBalance: number | bigint;
}

type ByMonth = Record<MonthKey, bigint>;

export interface PlanTotals {
  bySection: Record<PlanSection, ByMonth>;
  bySubgroup: Record<string, ByMonth>;
  net: ByMonth;
  cumulativeBalance: ByMonth;
  cumulativeSavings: ByMonth;
  availablePlusSaved: ByMonth;
  /** id de fila o agregado (`income`, `subgroup:<id>`, `net`, `cumulative`…) → año → total */
  yearTotals: Record<string, Record<number, bigint>>;
  rowTotal: Record<string, bigint>;
  /** null en filas de saldo (FR-015a); redondeado alejándose de cero */
  rowAverage: Record<string, bigint | null>;
  firstNegativeMonthKey: MonthKey | null;
}

const ZERO = BigInt(0);
const TWO = BigInt(2);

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
  for (const sg of input.subgroups) bySubgroup[sg.id] = {};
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
    for (const id of Object.keys(bySubgroup)) bySubgroup[id][mk] = ZERO;
  }

  // Filas: total, años y agregados por sección/subgrupo (solo visibles).
  for (const row of rows) {
    const years: Record<number, bigint> = {};
    let total = ZERO;
    for (const mk of monthKeys) {
      const cents = cells.get(`${row.id}:${mk}`);
      if (!cents) continue;
      const v = BigInt(cents);
      total += v;
      const year = fromMonthKey(mk).year;
      years[year] = (years[year] ?? ZERO) + v;
      if (!row.isHidden) {
        bySection[row.section][mk] += v;
        if (
          row.section === 'expense' &&
          row.subgroupId &&
          bySubgroup[row.subgroupId]
        ) {
          bySubgroup[row.subgroupId][mk] += v;
        }
      }
    }
    yearTotals[row.id] = years;
    rowTotal[row.id] = total;
    rowAverage[row.id] = n > 0 ? averageAwayFromZero(total, n) : ZERO;
  }

  // Netos y acumulados.
  let balance = BigInt(input.initialBalance);
  let savings = ZERO;
  let firstNegativeMonthKey: MonthKey | null = null;
  for (const mk of monthKeys) {
    const monthNet =
      bySection.income[mk] - bySection.expense[mk] - bySection.saving[mk];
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
  for (const [id, series] of flow) {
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
