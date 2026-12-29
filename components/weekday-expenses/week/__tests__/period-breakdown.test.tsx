import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PeriodBreakdown } from '@/components/weekday-expenses/week/period-breakdown';
import { summaryResponse } from '@/lib/weekday-expenses/__tests__/fixtures';
import type { Measure, SummaryResponse } from '@/types/weekday-expenses';

const nb = (text: string) => text.replace(/\$ /g, '$\u00a0');

const footnote = nb(
  '2 gastos por $ 40.000 quedaron fuera de las filas porque sus fechas no están en el mes de su periodo o son futuras'
);

async function open(measure: Measure, summary = summaryResponse) {
  const user = userEvent.setup();
  render(<PeriodBreakdown summary={summary} measure={measure} />);
  await user.click(
    screen.getByRole('button', { name: 'Comparar por periodo' })
  );
}

/** Each row as its cell texts; a marked cell ends in "*". */
const table = () =>
  screen.getAllByRole('row').map((row) =>
    Array.from(row.children, (cell) => {
      const marked = cell.querySelector('svg[aria-hidden="true"]');
      return `${cell.textContent}${marked ? '*' : ''}`;
    })
  );

const header = [
  'Periodo',
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo',
];
const zero = nb('$ 0');
const top = (amount: string) => `${nb(amount)}Mayor gasto*`;

describe('PeriodBreakdown', () => {
  it('renders nothing with a single period', () => {
    const single: SummaryResponse = {
      ...summaryResponse,
      periods: summaryResponse.periods.slice(0, 1),
      rows: summaryResponse.rows.slice(0, 1),
    };
    const { container } = render(
      <PeriodBreakdown summary={single} measure="total" />
    );

    expect(container).toBeEmptyDOMElement();
  });

  it('starts closed', () => {
    render(<PeriodBreakdown summary={summaryResponse} measure="total" />);

    expect(
      screen.getByRole('button', { name: 'Comparar por periodo' })
    ).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  // The floating assistant button sits in the bottom right corner.
  it('has a trigger only as wide as its text', () => {
    render(<PeriodBreakdown summary={summaryResponse} measure="total" />);
    const trigger = screen.getByRole('button', {
      name: 'Comparar por periodo',
    });

    expect(trigger).toHaveClass('inline-flex');
    expect(trigger).not.toHaveClass('w-full');
    expect(trigger).not.toHaveClass('justify-between');
  });

  it('shows one row per period in total, without the outside line', async () => {
    await open('total');

    expect(table()).toEqual([
      header,
      [
        'Agosto 2026Mayor gasto: lunes y viernes',
        top('$ 90.000'),
        zero,
        zero,
        zero,
        top('$ 90.000'),
        zero,
        zero,
      ],
      [
        'Diciembre 2026Mayor gasto: miércoles',
        zero,
        zero,
        top('$ 20.000'),
        nb('$ 10.000'),
        zero,
        zero,
        zero,
      ],
    ]);
    expect(screen.queryByText(/fuera de las filas/)).not.toBeInTheDocument();
  });

  it('shows averages per period and what stayed outside the rows', async () => {
    await open('average');

    expect(table().slice(1)).toEqual([
      [
        'Agosto 2026Mayor gasto: lunes',
        top('$ 18.000'),
        zero,
        zero,
        zero,
        nb('$ 15.000'),
        zero,
        zero,
      ],
      [
        'Diciembre 2026Mayor gasto: miércoles',
        zero,
        zero,
        top('$ 5.000'),
        zero,
        zero,
        zero,
        zero,
      ],
    ]);
    expect(screen.getByText(/fuera de las filas/).textContent).toBe(footnote);
  });

  it('shows days without occurrences and rows without a top day', async () => {
    const summary: SummaryResponse = {
      ...summaryResponse,
      rows: summaryResponse.rows.map((row) => ({
        periodId: row.periodId,
        weekdays: row.weekdays.map((cell) => ({
          ...cell,
          totalCents: 0,
          averageCents: 0,
          occurrences: 0,
        })),
      })),
      notices: {
        ...summaryResponse.notices,
        outsideRowAverage: { count: 0, amountCents: 0 },
      },
    };
    await open('average', summary);

    expect(table()[1]).toEqual([
      'Agosto 2026Sin mayor gasto',
      ...Array(7).fill('Sin promedio'),
    ]);
    expect(screen.queryByText(/fuera de las filas/)).not.toBeInTheDocument();
  });

  it('scrolls on its own, with headers and a fixed first column', async () => {
    await open('total');
    const region = screen.getByRole('region', {
      name: 'Gasto por periodo y día de la semana',
    });

    expect(region).toHaveAttribute('tabindex', '0');
    expect(region).toHaveClass('overflow-x-auto');
    expect(
      within(region)
        .getAllByRole('rowheader')
        .map((cell) => cell.classList.contains('sticky'))
    ).toEqual([true, true]);
    expect(
      within(region)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent)
    ).toEqual(header);
  });
});
