'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { TrendingUp } from 'lucide-react';
import type {
  CalendarColumn,
  CalendarDay,
  MonthGrid as Grid,
} from '@/lib/weekday-expenses/calendar/grid';
import {
  formatLongDate,
  formatMonth,
  WEEKDAY_NAMES,
  WEEKDAY_PLURALS,
} from '@/lib/weekday-expenses/dates';
import {
  centsToPesos,
  formatCompactPesos,
  formatPesos,
} from '@/lib/weekday-expenses/money';
import { cn } from '@/lib/utils';

const money = (cents: number) => formatPesos(centsToPesos(cents));

const cellButton =
  'flex w-full flex-col items-center rounded-md border text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring';

/**
 * Whether some full amount is wider than its cell. The measured copy is always
 * the full one, so abbreviating does not change the answer.
 */
function useAmountsOverflow(grid: Grid) {
  const ref = useRef<HTMLDivElement>(null);
  const [overflows, setOverflows] = useState(false);

  const measure = () => {
    const probes = ref.current?.querySelectorAll<HTMLElement>('[data-probe]');
    setOverflows(
      Array.from(probes ?? []).some(
        (probe) => probe.offsetWidth > probe.parentElement!.clientWidth
      )
    );
  };

  useLayoutEffect(measure, [grid]);

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined' || !ref.current) return;
    const observer = new ResizeObserver(measure);
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);

  return { ref, overflows };
}

/** Abbreviated below 640 px; from there, only when `abbreviate`. */
function Amount({ cents, abbreviate }: AmountProps) {
  const compact = formatCompactPesos(centsToPesos(cents));
  return (
    <span className="relative block w-full overflow-hidden whitespace-nowrap text-[11px] tabular-nums sm:text-xs">
      <span data-probe aria-hidden="true" className="invisible absolute">
        {money(cents)}
      </span>
      <span data-amount="narrow" className="sm:hidden">
        {compact}
      </span>
      <span data-amount="wide" className="hidden sm:inline">
        {abbreviate ? compact : money(cents)}
      </span>
    </span>
  );
}

interface AmountProps {
  cents: number;
  abbreviate: boolean;
}

function DateCell({
  cell,
  abbreviate,
  onSelect,
}: {
  cell: CalendarDay;
  abbreviate: boolean;
  onSelect: (date: string) => void;
}) {
  return (
    <button
      type="button"
      className={cn(cellButton, 'relative min-h-12 py-1')}
      aria-label={`${formatLongDate(cell.date)}, ${money(cell.amountCents)}`}
      // Safari does not focus a button on a mouse click, and the focus has to
      // come back here when the detail closes.
      onClick={(event) => {
        event.currentTarget.focus();
        onSelect(cell.date);
      }}
    >
      <span
        aria-hidden="true"
        className="absolute inset-0 rounded-md bg-primary"
        style={{ opacity: cell.intensity * 0.5 }}
      />
      <span className="relative text-xs font-medium">{cell.day}</span>
      <span className="relative block w-full">
        <Amount cents={cell.amountCents} abbreviate={abbreviate} />
      </span>
    </button>
  );
}

const columnLabel = ({ weekday, totalCents }: CalendarColumn) =>
  `Total de los ${WEEKDAY_PLURALS[weekday]}: ${money(totalCents)}`;

interface MonthGridProps {
  grid: Grid;
  onSelectDate: (date: string) => void;
}

export function MonthGrid({ grid, onSelectDate }: MonthGridProps) {
  const { ref, overflows } = useAmountsOverflow(grid);
  const [shown, setShown] = useState<CalendarColumn | null>(null);

  return (
    <div ref={ref} className="-mx-3 space-y-2 sm:mx-0">
      <table className="w-full table-fixed border-separate border-spacing-0.5">
        <caption className="sr-only">
          Calendario de {formatMonth(grid.month)}
        </caption>
        <thead>
          <tr>
            {grid.columns.map(({ weekday }) => (
              <th
                key={weekday}
                scope="col"
                className="text-xs font-medium text-muted-foreground"
              >
                <span aria-hidden="true" className="capitalize">
                  {WEEKDAY_NAMES[weekday].slice(0, 3)}
                </span>
                <span className="sr-only">{WEEKDAY_NAMES[weekday]}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {grid.weeks.map((week, row) => (
            <tr key={row}>
              {week.map((cell, column) => (
                <td key={column} className="p-0 align-top">
                  {cell && (
                    <DateCell
                      cell={cell}
                      abbreviate={overflows}
                      onSelect={onSelectDate}
                    />
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            {grid.columns.map((column) => (
              <td key={column.weekday} className="p-0 pt-1 align-bottom">
                <button
                  type="button"
                  className={cn(
                    cellButton,
                    'min-h-11 justify-end py-1 font-semibold hover:bg-muted',
                    column.highlighted && 'border-2 border-foreground'
                  )}
                  aria-label={
                    column.highlighted
                      ? `${columnLabel(column)}, mayor gasto`
                      : columnLabel(column)
                  }
                  onFocus={() => setShown(column)}
                  onClick={() => setShown(column)}
                  onBlur={() => setShown(null)}
                >
                  {column.highlighted && (
                    <TrendingUp aria-hidden="true" className="h-3 w-3" />
                  )}
                  <Amount cents={column.totalCents} abbreviate={overflows} />
                </button>
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
      <p data-testid="column-total" className="min-h-5 px-3 text-sm sm:px-0">
        {shown && columnLabel(shown)}
      </p>
      <p className="px-3 text-sm font-semibold sm:px-0">
        Total del mes: {money(grid.totalCents)}
      </p>
    </div>
  );
}
