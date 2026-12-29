import {
  buildMonthGrid,
  calendarPhrase,
  type CalendarDay,
} from '@/lib/weekday-expenses/calendar/grid';
import { calendarResponse } from '@/lib/weekday-expenses/__tests__/fixtures';
import type { CalendarResponse } from '@/types/weekday-expenses';

type Days = CalendarResponse['days'];

const day = (date: string, amountCents: number, count = 1) => ({
  date,
  amountCents,
  count,
});

const august = () =>
  buildMonthGrid(calendarResponse.month, calendarResponse.days);

const cell = (
  dayNumber: number,
  amountCents = 0,
  count = 0,
  intensity = 0
): CalendarDay => ({
  date: `2026-08-${String(dayNumber).padStart(2, '0')}`,
  day: dayNumber,
  amountCents,
  count,
  intensity,
});

const sum = (values: number[]) => values.reduce((a, b) => a + b, 0);

/** The phrase has the non-breaking space of the money format. */
const plain = (text: string) => text.replace(/\u00a0/g, ' ');

describe('buildMonthGrid', () => {
  it('lays the month out from Monday to Sunday with every date', () => {
    expect(august()).toEqual({
      month: '2026-08',
      weeks: [
        [null, null, null, null, null, cell(1), cell(2)],
        [
          cell(3, 4000000, 1, 0.5),
          cell(4),
          cell(5),
          cell(6),
          cell(7, 6000000, 1, 0.75),
          cell(8),
          cell(9),
        ],
        [
          cell(10, 5000000, 1, 0.625),
          cell(11),
          cell(12),
          cell(13),
          cell(14, 8000000, 2, 1),
          cell(15),
          cell(16),
        ],
        [
          cell(17),
          cell(18),
          cell(19, -500000, 1, 0),
          cell(20),
          cell(21),
          cell(22),
          cell(23),
        ],
        [cell(24), cell(25), cell(26), cell(27), cell(28), cell(29), cell(30)],
        [cell(31, 5000000, 1, 0.625), null, null, null, null, null, null],
      ],
      columns: [
        { weekday: 1, totalCents: 14000000, highlighted: true },
        { weekday: 2, totalCents: 0, highlighted: false },
        { weekday: 3, totalCents: -500000, highlighted: false },
        { weekday: 4, totalCents: 0, highlighted: false },
        { weekday: 5, totalCents: 14000000, highlighted: true },
        { weekday: 6, totalCents: 0, highlighted: false },
        { weekday: 7, totalCents: 0, highlighted: false },
      ],
      totalCents: 27500000,
      count: 7,
    });
  });

  it('keeps dates, columns and month total equal', () => {
    const grid = august();
    const dates = grid.weeks.flat().map((c) => c?.amountCents ?? 0);

    expect(sum(dates)).toEqual(grid.totalCents);
    expect(sum(grid.columns.map((c) => c.totalCents))).toEqual(grid.totalCents);
  });

  it('has no padding in a month of four exact weeks', () => {
    const grid = buildMonthGrid('2027-02', []);

    expect(grid.weeks.map((week) => week.map((c) => c?.day ?? null))).toEqual([
      [1, 2, 3, 4, 5, 6, 7],
      [8, 9, 10, 11, 12, 13, 14],
      [15, 16, 17, 18, 19, 20, 21],
      [22, 23, 24, 25, 26, 27, 28],
    ]);
  });

  it('gives no intensity to an amount that shows as zero pesos', () => {
    const grid = buildMonthGrid('2027-02', [
      day('2027-02-01', 49),
      day('2027-02-02', 50),
      day('2027-02-03', 100),
    ]);

    expect(grid.weeks[0].slice(0, 3).map((c) => c?.intensity)).toEqual([
      0, 0.5, 1,
    ]);
  });

  it('highlights columns that tie once rounded to pesos', () => {
    const grid = buildMonthGrid('2027-02', [
      day('2027-02-01', 10040),
      day('2027-02-02', 10049),
    ]);

    expect(grid.columns.map((c) => c.highlighted)).toEqual([
      true,
      true,
      false,
      false,
      false,
      false,
      false,
    ]);
  });
});

describe('calendarPhrase', () => {
  const phrase = (days: Days) =>
    plain(calendarPhrase(buildMonthGrid('2026-08', days)));

  it('names the weekday with the largest column total', () => {
    expect(
      phrase([day('2026-08-07', 42000000), day('2026-08-03', 100)])
    ).toEqual(
      'En agosto de 2026, el viernes es el día en que más gastaste: $ 420.000 en total'
    );
  });

  it('names every weekday that ties', () => {
    expect(
      phrase([day('2026-08-03', 10000), day('2026-08-04', 10000)])
    ).toEqual(
      'En agosto de 2026, lunes y martes empatan como los días en que más gastaste: $ 100 en total'
    );
    expect(plain(calendarPhrase(august()))).toEqual(
      'En agosto de 2026, lunes y viernes empatan como los días en que más gastaste: $ 140.000 en total'
    );
  });

  it('says that the month has no expenses', () => {
    expect(phrase([])).toEqual('No hay gastos confirmados en agosto de 2026');
  });

  it('says that no weekday is above zero', () => {
    expect(phrase([day('2026-08-19', -500000)])).toEqual(
      'Ningún día tiene un gasto mayor que cero'
    );
    expect(phrase([day('2026-08-19', 0)])).toEqual(
      'Ningún día tiene un gasto mayor que cero'
    );
  });
});
