import type {
  ColumnarRow,
  ColumnarSubgroup,
  MonthKey,
  PlanSection,
} from '@/types/columnar-plan';
import { computePlanTotals, type PlanTotals } from './calculations';
import { formatMonthLabel, fromMonthKey } from './months';
import { displayRows } from './row-order';

export type ExportColumn =
  | { kind: 'month'; monthKey: MonthKey; label: string }
  | { kind: 'year'; year: number; label: string };

export type ExportRowKind =
  | 'initial'
  | 'section'
  | 'subgroup'
  | 'row'
  | 'footer';

export interface ExportRow {
  kind: ExportRowKind;
  label: string;
  /** Alineado con `columns`; centavos, `null` = celda vacía. */
  values: (bigint | null)[];
  total: bigint | null;
  average: bigint | null;
}

export interface ColumnarExportModel {
  planName: string;
  firstMonthKey: MonthKey;
  lastMonthKey: MonthKey;
  columns: ExportColumn[];
  /** Encabezados: Concepto, columnas, Total, Promedio. */
  headers: string[];
  rows: ExportRow[];
}

export interface ExportModelInput {
  planName: string;
  monthKeys: MonthKey[];
  rows: ColumnarRow[];
  subgroups: ColumnarSubgroup[];
  /** `${rowId}:${monthKey}` → centavos */
  cells: Map<string, number>;
  initialBalanceCents: number;
}

const ZERO = BigInt(0);

const SECTIONS: { id: PlanSection; label: string }[] = [
  { id: 'income', label: 'Ingresos' },
  { id: 'expense', label: 'Gastos' },
  { id: 'saving', label: 'Ahorros' },
];

/**
 * Modelo plano de la exportación a Excel. Siempre sale expandido (el colapso
 * de la vista se ignora) y sin filas ocultas; todo total viene de
 * `computePlanTotals` para coincidir con la pantalla.
 */
export function buildExportModel(input: ExportModelInput): ColumnarExportModel {
  const { monthKeys, rows, subgroups, cells } = input;
  const totals = computePlanTotals({
    monthKeys,
    rows,
    subgroups,
    cells,
    initialBalance: input.initialBalanceCents,
  });

  const columns: ExportColumn[] = [];
  let currentYear: number | null = null;
  for (const monthKey of monthKeys) {
    const year = fromMonthKey(monthKey).year;
    if (currentYear !== null && year !== currentYear) {
      columns.push({
        kind: 'year',
        year: currentYear,
        label: `Total ${currentYear}`,
      });
    }
    currentYear = year;
    columns.push({
      kind: 'month',
      monthKey,
      label: formatMonthLabel(monthKey),
    });
  }
  if (currentYear !== null) {
    columns.push({
      kind: 'year',
      year: currentYear,
      label: `Total ${currentYear}`,
    });
  }

  const build = (
    kind: ExportRowKind,
    label: string,
    id: string,
    monthValue: (mk: MonthKey) => bigint | null,
    average: (id: string) => bigint | null = (i) => totals.rowAverage[i] ?? null
  ): ExportRow => ({
    kind,
    label,
    values: columns.map((col) =>
      col.kind === 'month'
        ? monthValue(col.monthKey)
        : (totals.yearTotals[id]?.[col.year] ?? ZERO)
    ),
    total: totals.rowTotal[id] ?? ZERO,
    average: average(id),
  });

  const aggregate = (
    kind: ExportRowKind,
    label: string,
    id: string,
    series: Record<MonthKey, bigint>
  ) => build(kind, label, id, (mk) => series[mk] ?? ZERO);

  const dataRow = (row: ColumnarRow) =>
    build('row', row.name, row.id, (mk) => {
      const cents = cells.get(`${row.id}:${mk}`);
      return cents ? BigInt(cents) : null;
    });

  const out: ExportRow[] = [];

  // Saldo inicial: solo el valor en el primer mes; el resto queda vacío.
  out.push({
    kind: 'initial',
    label: `Saldo inicial (antes de ${formatMonthLabel(monthKeys[0])})`,
    values: columns.map((col) =>
      col.kind === 'month' && col.monthKey === monthKeys[0]
        ? BigInt(input.initialBalanceCents)
        : null
    ),
    total: null,
    average: null,
  });

  for (const { id, label } of SECTIONS) {
    out.push(aggregate('section', label, id, totals.bySection[id]));
    const visible = (list: ColumnarRow[]) => list.filter((r) => !r.isHidden);
    const sectionRows = visible(displayRows(rows, subgroups, id));
    if (id === 'expense') {
      const sortedSubgroups = [...subgroups].sort(
        (a, b) => a.displayOrder - b.displayOrder
      );
      for (const sg of sortedSubgroups) {
        out.push(
          aggregate(
            'subgroup',
            sg.name,
            `subgroup:${sg.id}`,
            totals.bySubgroup[sg.id]
          )
        );
        sectionRows
          .filter((r) => r.subgroupId === sg.id)
          .forEach((r) => out.push(dataRow(r)));
      }
      sectionRows
        .filter((r) => !r.subgroupId)
        .forEach((r) => out.push(dataRow(r)));
    } else {
      sectionRows.forEach((r) => out.push(dataRow(r)));
    }
  }

  const footer: [string, string, keyof PlanTotals][] = [
    ['Neto del mes', 'net', 'net'],
    ['Saldo acumulado', 'cumulative', 'cumulativeBalance'],
    ['Ahorro acumulado', 'cumulativeSavings', 'cumulativeSavings'],
    ['Total disponible + ahorrado', 'availablePlusSaved', 'availablePlusSaved'],
  ];
  for (const [label, id, key] of footer) {
    out.push(
      aggregate('footer', label, id, totals[key] as Record<MonthKey, bigint>)
    );
  }

  return {
    planName: input.planName,
    firstMonthKey: monthKeys[0],
    lastMonthKey: monthKeys[monthKeys.length - 1],
    columns,
    headers: ['Concepto', ...columns.map((c) => c.label), 'Total', 'Promedio'],
    rows: out,
  };
}
