import type {
  ColumnarRow,
  ColumnarSubgroup,
  MonthKey,
  PlanSection,
} from '@/types/columnar-plan';
import { computePlanTotals, type PlanTotals } from './calculations';
import { cellKey, isSplitRow, type CellSlot } from './cell-key';
import { balanceToCents } from './money';
import { formatMonthLabel, fromMonthKey } from './months';
import { displayRows } from './row-order';

export type ExportSlot = CellSlot;

/**
 * Columna hoja: cada mes, cada total anual, el Total y el Promedio salen en
 * Débito, Crédito y Total.
 */
export type ExportColumn =
  | { kind: 'month'; monthKey: MonthKey; slot: ExportSlot; label: string }
  | { kind: 'year'; year: number; slot: ExportSlot; label: string }
  | { kind: 'total'; slot: ExportSlot; label: string }
  | { kind: 'average'; slot: ExportSlot; label: string };

export type ExportRowKind =
  | 'initial'
  | 'section'
  | 'subgroup'
  | 'row'
  | 'footer';

export interface ExportRow {
  kind: ExportRowKind;
  label: string;
  /** Alineado con `columns` (todas las hojas); centavos, `null` = vacía. */
  values: (bigint | null)[];
}

export interface ColumnarExportModel {
  planName: string;
  firstMonthKey: MonthKey;
  lastMonthKey: MonthKey;
  columns: ExportColumn[];
  /** Encabezados: Concepto y una por columna hoja. */
  headers: string[];
  rows: ExportRow[];
}

export interface ExportModelInput {
  planName: string;
  monthKeys: MonthKey[];
  rows: ColumnarRow[];
  subgroups: ColumnarSubgroup[];
  /** `cellKey(rowId, monthKey, paymentType)` → centavos */
  cells: Map<string, number>;
  initialBalanceCents: number;
}

const ZERO = BigInt(0);

const SLOTS: { slot: ExportSlot; label: string }[] = [
  { slot: 'debit', label: 'Débito' },
  { slot: 'credit', label: 'Crédito' },
  { slot: 'total', label: 'Total' },
];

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
  const pushYear = (year: number) => {
    for (const { slot, label } of SLOTS) {
      columns.push({
        kind: 'year',
        year,
        slot,
        label: `Total ${year} ${label}`,
      });
    }
  };
  let currentYear: number | null = null;
  for (const monthKey of monthKeys) {
    const year = fromMonthKey(monthKey).year;
    if (currentYear !== null && year !== currentYear) pushYear(currentYear);
    currentYear = year;
    for (const { slot, label } of SLOTS) {
      columns.push({
        kind: 'month',
        monthKey,
        slot,
        label: `${formatMonthLabel(monthKey)} ${label}`,
      });
    }
  }
  if (currentYear !== null) pushYear(currentYear);
  for (const { slot, label } of SLOTS) {
    columns.push({ kind: 'total', slot, label: `Total ${label}` });
  }
  for (const { slot, label } of SLOTS) {
    columns.push({ kind: 'average', slot, label: `Promedio ${label}` });
  }

  /** Id en `yearTotals`/`rowTotal`/`rowAverage` según el slot; `null` si la fila no se divide. */
  const yearId = (id: string, slot: ExportSlot, split: boolean) =>
    slot === 'total' ? id : split ? `${id}:${slot}` : null;

  const build = (
    kind: ExportRowKind,
    label: string,
    id: string,
    split: boolean,
    monthValue: (mk: MonthKey, slot: ExportSlot) => bigint | null
  ): ExportRow => ({
    kind,
    label,
    values: columns.map((col) => {
      if (col.slot !== 'total' && !split) return null;
      if (col.kind === 'month') return monthValue(col.monthKey, col.slot);
      const key = yearId(id, col.slot, split);
      if (key === null) return null;
      if (col.kind === 'year')
        return totals.yearTotals[key]?.[col.year] ?? ZERO;
      if (col.kind === 'total') return totals.rowTotal[key] ?? ZERO;
      return totals.rowAverage[key] ?? null;
    }),
  });

  /** Agregado de flujo: `byPayment` presente → se divide en Débito/Crédito. */
  const aggregate = (
    kind: ExportRowKind,
    label: string,
    id: string,
    series: Record<MonthKey, bigint>,
    byPayment?: {
      debit: Record<MonthKey, bigint>;
      credit: Record<MonthKey, bigint>;
    }
  ) =>
    build(kind, label, id, byPayment !== undefined, (mk, slot) =>
      slot === 'total' ? (series[mk] ?? ZERO) : (byPayment![slot][mk] ?? ZERO)
    );

  const dataRow = (row: ColumnarRow) => {
    const split = isSplitRow(row);
    const cell = (mk: MonthKey, slot: 'debit' | 'credit') => {
      const cents = cells.get(cellKey(row.id, mk, slot));
      return cents ? BigInt(cents) : null;
    };
    return build('row', row.name, row.id, split, (mk, slot) => {
      if (slot !== 'total') return cell(mk, slot);
      const debit = cell(mk, 'debit');
      const credit = split ? cell(mk, 'credit') : null;
      return debit === null && credit === null
        ? null
        : (debit ?? ZERO) + (credit ?? ZERO);
    });
  };

  const out: ExportRow[] = [];

  // Saldo inicial: solo el valor en el Total del primer mes; el resto vacío.
  const pushInitial = (label: string, cents: number) =>
    out.push({
      kind: 'initial',
      label: `${label} (antes de ${formatMonthLabel(monthKeys[0])})`,
      values: columns.map((col) =>
        col.kind === 'month' &&
        col.monthKey === monthKeys[0] &&
        col.slot === 'total'
          ? BigInt(cents)
          : null
      ),
    });
  pushInitial('Saldo inicial', input.initialBalanceCents);
  for (const row of displayRows(rows, subgroups, 'saving')) {
    const cents = balanceToCents(row.initialBalance);
    if (!row.isHidden && cents !== 0) {
      pushInitial(`Saldo inicial de ${row.name}`, cents);
    }
  }

  for (const { id, label } of SECTIONS) {
    out.push(
      aggregate(
        'section',
        label,
        id,
        totals.bySection[id],
        id === 'expense' ? totals.expenseByPayment : undefined
      )
    );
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
            totals.bySubgroup[sg.id],
            totals.bySubgroupByPayment[sg.id]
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
    headers: ['Concepto', ...columns.map((c) => c.label)],
    rows: out,
  };
}
