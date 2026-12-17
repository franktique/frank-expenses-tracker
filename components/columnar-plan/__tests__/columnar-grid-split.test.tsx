import { useMemo, useState } from 'react';
import { fireEvent, render } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ColumnarGrid } from '@/components/columnar-plan/columnar-grid';
import { cellKey } from '@/lib/columnar-plan/cell-key';
import { computePlanTotals } from '@/lib/columnar-plan/calculations';
import { formatCop as rawFormatCop } from '@/lib/columnar-plan/money';
import type {
  ColumnarRow,
  ColumnarSubgroup,
  ColumnarViewState,
  PaymentView,
} from '@/types/columnar-plan';
import {
  EXPENSE,
  INCOME,
  MARCH,
  MONTHS,
  ROWS,
  SAVING,
  START,
  scenarioCells,
} from './fixtures';

const formatCop = (c: number) => rawFormatCop(c).replace(/\s/g, ' ');
const PESO = 100;
const SUBGROUP = '44444444-4444-4444-8444-444444444444';
const SUB_EXPENSE = '55555555-5555-4555-8555-555555555555';

const SUBGROUPS: ColumnarSubgroup[] = [
  { id: SUBGROUP, name: 'Hogar', displayOrder: 0 } as ColumnarSubgroup,
];
const SPLIT_ROWS: ColumnarRow[] = [
  ...ROWS,
  {
    id: SUB_EXPENSE,
    section: 'expense',
    name: 'Servicios',
    categoryId: null,
    categoryDeleted: false,
    subgroupId: SUBGROUP,
    displayOrder: 1,
    isHidden: false,
  },
];

/** Débito 6M + Crédito 2M de Arriendo; Débito 1M + Crédito 500k de Servicios. */
const baseCells = () =>
  scenarioCells(
    Object.fromEntries(
      MONTHS.flatMap((mk) => [
        [cellKey(EXPENSE, mk, 'credit'), 2_000_000 * PESO],
        [cellKey(SUB_EXPENSE, mk, 'debit'), 1_000_000 * PESO],
        [cellKey(SUB_EXPENSE, mk, 'credit'), 500_000 * PESO],
      ])
    )
  );

function Harness({
  paymentView = 'split',
  initialView = {},
}: {
  paymentView?: PaymentView;
  initialView?: ColumnarViewState;
}) {
  const [cells, setCells] = useState(baseCells);
  const [view, setView] = useState(initialView);
  const totals = useMemo(
    () =>
      computePlanTotals({
        monthKeys: MONTHS,
        rows: SPLIT_ROWS,
        subgroups: SUBGROUPS,
        cells,
        initialBalance: 0,
      }),
    [cells]
  );
  return (
    <ColumnarGrid
      monthKeys={MONTHS}
      rows={SPLIT_ROWS}
      subgroups={SUBGROUPS}
      cells={cells}
      totals={totals}
      pendingKeys={new Set()}
      paymentView={paymentView}
      viewState={view}
      onViewStateChange={setView}
      onCellChange={(rowId, monthKey, paymentType, cents) =>
        setCells((prev) =>
          new Map(prev).set(cellKey(rowId, monthKey, paymentType), cents)
        )
      }
    />
  );
}

const one = (c: HTMLElement, sel: string) => {
  const el = c.querySelector<HTMLElement>(sel);
  if (!el) throw new Error(`No se encontró ${sel}`);
  return el;
};
const text = (c: HTMLElement, sel: string) =>
  one(c, sel).textContent?.replace(/\s/g, ' ');
const aggregate = (c: HTMLElement, id: string, mk: number) =>
  `[data-aggregate="${id}"][data-month="${mk}"]`;

describe('Vista Débito/Crédito', () => {
  it('encabezado de tres niveles: año, mes y subcolumnas', () => {
    const { container } = render(<Harness />);
    const rows = container.querySelectorAll('thead tr');
    expect(rows).toHaveLength(3);

    const year = one(container, '[data-year-header="2027"]');
    expect(year.getAttribute('colspan')).toBe('27');

    const month = one(container, `[data-month-header="${START}"]`);
    expect(month.getAttribute('colspan')).toBe('2');
    expect(text(container, `[data-subcol-header="${START}:debit"]`)).toBe(
      'Débito'
    );
    expect(text(container, `[data-subcol-header="${START}:credit"]`)).toBe(
      'Crédito'
    );
    expect(container.querySelectorAll('[data-subcol-header]')).toHaveLength(24);

    expect(one(container, '[data-summary-header="total"]')).toHaveAttribute(
      'colspan',
      '3'
    );
    expect(one(container, '[data-summary-header="average"]')).toHaveAttribute(
      'colspan',
      '3'
    );
    for (const group of ['total', 'average']) {
      expect(
        ['debit', 'credit', 'total'].map((slot) =>
          text(container, `[data-summary-subheader="${group}:${slot}"]`)
        )
      ).toEqual(['Débito', 'Crédito', 'Total']);
    }
  });

  it('las filas de gasto tienen dos celdas por mes y las de ingreso una que ocupa ambas', () => {
    const { container } = render(<Harness />);
    const debit = one(container, `[data-cell="${EXPENSE}:${START}:debit"]`);
    const credit = one(container, `[data-cell="${EXPENSE}:${START}:credit"]`);
    expect(debit).toHaveTextContent(formatCop(6_000_000 * PESO));
    expect(credit).toHaveTextContent(formatCop(2_000_000 * PESO));
    expect(debit).not.toHaveAttribute('colspan');
    expect(credit).not.toHaveAttribute('colspan');
    expect(
      container.querySelectorAll(`[data-row="${EXPENSE}"] [data-col-month]`)
    ).toHaveLength(24);

    for (const id of [INCOME, SAVING]) {
      const cell = one(container, `[data-cell="${id}:${START}:debit"]`);
      expect(cell.getAttribute('colspan')).toBe('2');
      expect(
        container.querySelector(`[data-cell="${id}:${START}:credit"]`)
      ).toBeNull();
      expect(
        container.querySelectorAll(`[data-row="${id}"] [data-col-month]`)
      ).toHaveLength(12);
    }
  });

  it('Total y Promedio por fila muestran Débito, Crédito y Total', () => {
    const { container } = render(<Harness />);
    expect(text(container, `[data-row-total="${EXPENSE}:debit"]`)).toContain(
      '72.000.000'
    );
    expect(text(container, `[data-row-total="${EXPENSE}:credit"]`)).toContain(
      '24.000.000'
    );
    expect(text(container, `[data-row-total="${EXPENSE}"]`)).toContain(
      '96.000.000'
    );
    expect(text(container, `[data-row-average="${EXPENSE}:debit"]`)).toContain(
      '6.000.000'
    );
    expect(text(container, `[data-row-average="${EXPENSE}:credit"]`)).toContain(
      '2.000.000'
    );
    expect(text(container, `[data-row-average="${EXPENSE}"]`)).toContain(
      '8.000.000'
    );
    // Ingresos no se dividen: una celda que ocupa las tres subcolumnas.
    const income = one(container, `[data-row-total="${INCOME}"]`);
    expect(income.getAttribute('colspan')).toBe('3');
    expect(income).toHaveTextContent('120.000.000');
    expect(
      container.querySelector(`[data-row-total="${INCOME}:debit"]`)
    ).toBeNull();
  });

  it('un año colapsado muestra Débito, Crédito y Total', () => {
    const { container } = render(
      <Harness initialView={{ collapsedYears: [2027] }} />
    );
    expect(
      one(container, '[data-year-header-total="2027"]').getAttribute('colspan')
    ).toBe('3');
    expect(
      ['debit', 'credit', 'total'].map((slot) =>
        text(container, `[data-year-subheader="2027:${slot}"]`)
      )
    ).toEqual(['Débito', 'Crédito', 'Total']);
    expect(
      ['debit', 'credit', 'total'].map((slot) => {
        const id = slot === 'total' ? EXPENSE : `${EXPENSE}:${slot}`;
        return text(container, `[data-year-total="${id}:2027"]`);
      })
    ).toEqual([
      expect.stringContaining('72.000.000'),
      expect.stringContaining('24.000.000'),
      expect.stringContaining('96.000.000'),
    ]);
    const incomeYear = one(container, `[data-year-total="${INCOME}:2027"]`);
    expect(incomeYear.getAttribute('colspan')).toBe('3');
    expect(incomeYear).toHaveTextContent('120.000.000');
  });

  it('subgrupo y sección Gastos muestran subtotales por subcolumna', () => {
    const { container } = render(<Harness />);
    // Gastos: débito 6M + 1M, crédito 2M + 0,5M.
    expect(text(container, aggregate(container, 'expense:debit', MARCH))).toBe(
      formatCop(700_000_000)
    );
    expect(text(container, aggregate(container, 'expense:credit', MARCH))).toBe(
      formatCop(250_000_000)
    );
    // Subgrupo Hogar: solo Servicios.
    expect(
      text(container, aggregate(container, `subgroup:${SUBGROUP}:debit`, MARCH))
    ).toBe(formatCop(100_000_000));
    expect(
      text(
        container,
        aggregate(container, `subgroup:${SUBGROUP}:credit`, MARCH)
      )
    ).toBe(formatCop(50_000_000));
    // Ingresos y Ahorros: un subtotal que ocupa ambas subcolumnas.
    for (const id of ['income', 'saving']) {
      expect(one(container, aggregate(container, id, MARCH))).toHaveAttribute(
        'colspan',
        '2'
      );
    }
  });

  it('Neto y Saldo acumulado excluyen el Crédito', () => {
    const { container } = render(<Harness />);
    // Neto = 10M − (6M + 1M) − 1M = 2M; el crédito (2,5M) no cuenta.
    expect(text(container, aggregate(container, 'net', MARCH))).toBe(
      formatCop(200_000_000)
    );
    expect(text(container, aggregate(container, 'cumulative', MARCH))).toBe(
      formatCop(600_000_000)
    );
    expect(one(container, aggregate(container, 'net', MARCH))).toHaveAttribute(
      'colspan',
      '2'
    );
  });

  it('confirmar un Crédito actualiza el tooltip y los subtotales en el mismo render', async () => {
    const user = userEvent.setup();
    const { container } = render(<Harness />);
    const credit = one(container, `[data-cell="${EXPENSE}:${MARCH}:credit"]`);
    await user.click(credit);
    await user.keyboard('{Control>}a{/Control}3000000{Enter}');

    expect(credit).toHaveTextContent(formatCop(300_000_000));
    const expected = `Débito ${rawFormatCop(600_000_000)} · Crédito ${rawFormatCop(300_000_000)} · Total ${rawFormatCop(900_000_000)}`;
    expect(credit.getAttribute('title')).toBe(expected);
    expect(
      one(container, `[data-cell="${EXPENSE}:${MARCH}:debit"]`).getAttribute(
        'title'
      )
    ).toBe(expected);
    expect(text(container, aggregate(container, 'expense:credit', MARCH))).toBe(
      formatCop(350_000_000)
    );
    expect(text(container, aggregate(container, 'expense:debit', MARCH))).toBe(
      formatCop(700_000_000)
    );
    // El saldo no cambia: el crédito no lo reduce.
    expect(text(container, aggregate(container, 'net', MARCH))).toBe(
      formatCop(200_000_000)
    );
  });
});

describe('Vista "Solo total"', () => {
  it('muestra una columna por mes con débito + crédito', () => {
    const { container } = render(<Harness paymentView="total" />);
    expect(container.querySelectorAll('thead tr')).toHaveLength(2);
    expect(container.querySelector('[data-subcol-header]')).toBeNull();
    expect(
      one(container, `[data-month-header="${START}"]`).hasAttribute('colspan')
    ).toBe(false);
    expect(one(container, '[data-year-header="2027"]')).toHaveAttribute(
      'colspan',
      '13'
    );

    const total = one(container, `[data-cell="${EXPENSE}:${START}:total"]`);
    expect(total).toHaveTextContent(formatCop(800_000_000));
    expect(total).toHaveAttribute('aria-readonly', 'true');
    expect(
      container.querySelector(`[data-cell="${EXPENSE}:${START}:credit"]`)
    ).toBeNull();
    // Ingresos siguen editables en la única columna.
    const income = one(container, `[data-cell="${INCOME}:${START}:total"]`);
    expect(income).not.toHaveAttribute('aria-readonly');
    expect(income).not.toHaveAttribute('colspan');
  });

  it('Total y Promedio son una sola columna', () => {
    const { container } = render(<Harness paymentView="total" />);
    expect(text(container, `[data-row-total="${EXPENSE}"]`)).toContain(
      '96.000.000'
    );
    expect(
      container.querySelector(`[data-row-total="${EXPENSE}:debit"]`)
    ).toBeNull();
    expect(
      one(container, `[data-row-total="${EXPENSE}"]`).hasAttribute('colspan')
    ).toBe(false);
    expect(text(container, aggregate(container, 'expense', MARCH))).toBe(
      formatCop(950_000_000)
    );
  });

  it('Neto y Saldo siguen sin restar el Crédito', () => {
    const { container } = render(<Harness paymentView="total" />);
    expect(text(container, aggregate(container, 'net', MARCH))).toBe(
      formatCop(200_000_000)
    );
  });

  it('colapsar un año deja una sola columna Total', () => {
    const { container, getByRole } = render(<Harness paymentView="total" />);
    fireEvent.click(getByRole('button', { name: 'Colapsar 2027' }));
    expect(
      one(container, '[data-year-header-total="2027"]').hasAttribute('colspan')
    ).toBe(false);
    expect(text(container, `[data-year-total="${EXPENSE}:2027"]`)).toContain(
      '96.000.000'
    );
  });
});
