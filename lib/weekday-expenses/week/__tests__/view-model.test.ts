import { summaryResponse } from '@/lib/weekday-expenses/__tests__/fixtures';
import {
  buildWeekViewModel,
  type WeekdayRow,
} from '@/lib/weekday-expenses/week/view-model';
import type {
  SummaryResponse,
  Weekday,
  WeekdayMeasure,
  WeekdaySummary,
} from '@/types/weekday-expenses';

/** `$ 1` and `1 %` carry a non-breaking space. */
const nb = (text: string) =>
  text.replace(/\$ /g, '$\u00a0').replace(/ %/g, '\u00a0%');

const none: WeekdayMeasure = {
  count: 0,
  amountCents: 0,
  hasNegative: false,
  largest: null,
};

const spent = (
  amountCents: number,
  overrides: Partial<WeekdayMeasure> = {}
): WeekdayMeasure => ({
  count: 1,
  amountCents,
  hasNegative: amountCents < 0,
  largest: {
    id: 'a',
    date: '2026-08-07',
    description: 'Mercado',
    categoryName: 'Hogar',
    amountCents,
  },
  ...overrides,
});

type DayInput = Partial<Omit<WeekdaySummary, 'weekday'>>;

function summary(days: Partial<Record<Weekday, DayInput>>): SummaryResponse {
  return {
    ...summaryResponse,
    weekdays: ([1, 2, 3, 4, 5, 6, 7] as Weekday[]).map((weekday) => ({
      weekday,
      occurrences: 4,
      total: none,
      average: days[weekday]?.total ?? none,
      ...days[weekday],
    })),
  };
}

const rowOf = (
  response: SummaryResponse,
  measure: 'total' | 'average',
  weekday: Weekday
): WeekdayRow =>
  buildWeekViewModel(response, measure).days[weekday - 1] as WeekdayRow;

describe('phrase', () => {
  it('names the day with the most spending in total', () => {
    const response = summary({
      5: { total: spent(125000000) },
      1: { total: spent(100) },
    });

    expect(buildWeekViewModel(response, 'total').phrase).toBe(
      nb('El viernes es el día en que más gastaste: $ 1.250.000 en total')
    );
  });

  it('names the day with the highest average', () => {
    const response = summary({
      5: { occurrences: 13, total: spent(124800000) },
    });

    expect(buildWeekViewModel(response, 'average').phrase).toBe(
      nb(
        'El viernes es el día en que más gastas en promedio: $ 96.000 por viernes'
      )
    );
  });

  it('names every day tied in total, as shown in pesos', () => {
    const response = summary({
      1: { total: spent(10040) },
      2: { total: spent(10049) },
    });

    expect(buildWeekViewModel(response, 'total').phrase).toBe(
      nb(
        'Lunes y martes empatan como los días en que más gastaste: $ 100 en total'
      )
    );
  });

  it('names every day tied in average', () => {
    const response = summary({
      1: { total: spent(40000) },
      2: { total: spent(40000) },
      6: { total: spent(40000) },
    });

    expect(buildWeekViewModel(response, 'average').phrase).toBe(
      nb(
        'Lunes, martes y sábado empatan como los días en que más gastas en promedio: $ 100 por día'
      )
    );
  });

  it.each(['total', 'average'] as const)(
    'says there are no expenses with %s',
    (measure) => {
      expect(buildWeekViewModel(summary({}), measure).phrase).toBe(
        'No hay gastos confirmados en los periodos elegidos'
      );
    }
  );

  it('says there are no expenses before saying there are no dates', () => {
    const response = summary({});
    response.weekdays = response.weekdays.map((day) => ({
      ...day,
      occurrences: 0,
    }));

    expect(buildWeekViewModel(response, 'average').phrase).toBe(
      'No hay gastos confirmados en los periodos elegidos'
    );
  });

  it('explains that no date has passed yet', () => {
    const response = summary({
      1: { total: spent(100000), average: none },
    });
    response.weekdays = response.weekdays.map((day) => ({
      ...day,
      occurrences: 0,
    }));

    expect(buildWeekViewModel(response, 'average').phrase).toBe(
      'Aún no hay fechas transcurridas en los periodos elegidos, así que no hay promedio'
    );
  });

  it('explains that there is nothing to average', () => {
    const response = summary({
      4: { total: spent(1000000), average: none },
    });

    expect(buildWeekViewModel(response, 'average').phrase).toBe(
      'No hay gastos para promediar en las fechas transcurridas'
    );
  });

  it.each(['total', 'average'] as const)(
    'says no day is above zero with %s',
    (measure) => {
      const response = summary({ 3: { total: spent(-500000) } });

      expect(buildWeekViewModel(response, measure).phrase).toBe(
        'Ningún día tiene un gasto mayor que cero'
      );
    }
  );
});

describe('days', () => {
  it('describes the seven days in total', () => {
    const { days } = buildWeekViewModel(summaryResponse, 'total');
    const zero = (weekday: Weekday, name: string, occurrences: number) => ({
      weekday,
      name,
      occurrences,
      amount: nb('$ 0'),
      secondary: nb('0 %'),
      barRatio: 0,
      highlighted: false,
      largestLine: null,
      accessibleName: nb(`${name}, $ 0, 0 % del total. Ver gastos`),
    });

    expect(days).toEqual([
      {
        weekday: 1,
        name: 'Lunes',
        occurrences: 9,
        amount: nb('$ 90.000'),
        secondary: nb('43 %'),
        barRatio: 1,
        highlighted: true,
        largestLine: nb(
          'Gasto más grande: Arriendo, $ 50.000 (56 % de lo gastado los lunes)'
        ),
        accessibleName: nb(
          'Lunes, mayor gasto, $ 90.000, 43 %. Gasto más grande: Arriendo, $ 50.000 (56 % de lo gastado los lunes). 43 % del total. Ver gastos'
        ),
      },
      zero(2, 'Martes', 8),
      {
        weekday: 3,
        name: 'Miércoles',
        occurrences: 8,
        amount: nb('$ 20.000'),
        secondary: nb('10 %'),
        barRatio: 20000 / 90000,
        highlighted: false,
        largestLine: null,
        accessibleName: nb('Miércoles, $ 20.000, 10 % del total. Ver gastos'),
      },
      {
        weekday: 4,
        name: 'Jueves',
        occurrences: 8,
        amount: nb('$ 10.000'),
        secondary: nb('5 %'),
        barRatio: 10000 / 90000,
        highlighted: false,
        largestLine: null,
        accessibleName: nb('Jueves, $ 10.000, 5 % del total. Ver gastos'),
      },
      {
        weekday: 5,
        name: 'Viernes',
        occurrences: 8,
        amount: nb('$ 90.000'),
        secondary: nb('43 %'),
        barRatio: 1,
        highlighted: true,
        largestLine: nb(
          'Gasto más grande: Cena, $ 60.000 (67 % de lo gastado los viernes)'
        ),
        accessibleName: nb(
          'Viernes, mayor gasto, $ 90.000, 43 %. Gasto más grande: Cena, $ 60.000 (67 % de lo gastado los viernes). 43 % del total. Ver gastos'
        ),
      },
      zero(6, 'Sábado', 9),
      zero(7, 'Domingo', 9),
    ]);
  });

  it('shows averages with occurrences and without share of the total', () => {
    const response = summary({
      5: { occurrences: 13, total: spent(124800000) },
      6: { occurrences: 1 },
      7: { occurrences: 0 },
    });

    expect(rowOf(response, 'average', 5)).toEqual({
      weekday: 5,
      name: 'Viernes',
      occurrences: 13,
      amount: nb('$ 96.000'),
      secondary: '13 viernes',
      barRatio: 1,
      highlighted: true,
      largestLine: nb(
        'Gasto más grande: Mercado, $ 1.248.000 (100 % de lo promediado los viernes)'
      ),
      accessibleName: nb(
        'Viernes, mayor gasto, $ 96.000, 13 viernes. Gasto más grande: Mercado, $ 1.248.000 (100 % de lo promediado los viernes). En promedio. Ver gastos'
      ),
    });
    expect(rowOf(response, 'average', 6)).toEqual({
      weekday: 6,
      name: 'Sábado',
      occurrences: 1,
      amount: nb('$ 0'),
      secondary: '1 sábado',
      barRatio: 0,
      highlighted: false,
      largestLine: null,
      accessibleName: nb('Sábado, $ 0, 1 sábado, en promedio. Ver gastos'),
    });
    expect(rowOf(response, 'average', 7)).toEqual({
      weekday: 7,
      name: 'Domingo',
      occurrences: 0,
      amount: 'Sin promedio',
      secondary: null,
      barRatio: 0,
      highlighted: false,
      largestLine: null,
      accessibleName: 'Domingo, sin promedio. Ver gastos',
    });
  });

  it('pluralizes the occurrences of weekend days', () => {
    expect(rowOf(summary({}), 'average', 6).secondary).toBe('4 sábados');
    expect(rowOf(summary({}), 'average', 7).secondary).toBe('4 domingos');
  });

  it('omits every share when some day is negative', () => {
    const response = summary({
      1: { total: spent(500000) },
      2: { total: spent(-100000) },
    });
    const { days } = buildWeekViewModel(response, 'total');

    expect(days.map((day) => day.secondary)).toEqual(Array(7).fill(null));
    expect(days[0]?.accessibleName).toBe(
      nb(
        'Lunes, mayor gasto, $ 5.000. Gasto más grande: Mercado, $ 5.000 (100 % de lo gastado los lunes). Ver gastos'
      )
    );
    expect(days[1]?.barRatio).toBe(0);
  });

  it('omits every share when the total is not positive', () => {
    const { days } = buildWeekViewModel(summary({}), 'total');

    expect(days.map((day) => day.secondary)).toEqual(Array(7).fill(null));
  });

  it('omits the share of the largest expense on a day with a refund', () => {
    const response = summary({
      1: { total: spent(500000, { hasNegative: true }) },
    });

    expect(rowOf(response, 'total', 1).largestLine).toBe(
      nb('Gasto más grande: Mercado, $ 5.000')
    );
  });

  it('names the category of a largest expense without description', () => {
    const measure = spent(500000);
    const response = summary({
      1: {
        total: {
          ...measure,
          largest: { ...measure.largest!, description: '' },
        },
      },
    });

    expect(rowOf(response, 'total', 1).largestLine).toBe(
      nb('Gasto más grande: Hogar, $ 5.000 (100 % de lo gastado los lunes)')
    );
  });
});

describe('notices', () => {
  const transfers = nb('Se excluyó 1 transferencia entre fondos por $ 20.000.');
  const outsideMonth = nb(
    '1 gasto por $ 30.000 tiene fecha fuera del mes de su periodo.'
  );

  it('leaves the average notice out of the total', () => {
    expect(buildWeekViewModel(summaryResponse, 'total').notices).toEqual([
      transfers,
      outsideMonth,
    ]);
  });

  it('adds what stayed outside the average', () => {
    expect(buildWeekViewModel(summaryResponse, 'average').notices).toEqual([
      transfers,
      outsideMonth,
      nb(
        '2 gastos por $ 40.000 no entran en el promedio porque sus fechas no están entre las consideradas.'
      ),
    ]);
  });
});
