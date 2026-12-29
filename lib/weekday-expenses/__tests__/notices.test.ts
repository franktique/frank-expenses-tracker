import {
  otherMonthPeriodNotice,
  outsideAverageNotice,
  outsidePeriodMonthNotice,
  outsideRowAverageNotice,
  transfersNotice,
  excludedCategoriesNotice,
} from '@/lib/weekday-expenses/notices';

const NBSP = '\u00a0';
const one = { count: 1, amountCents: 5000000 };
const two = { count: 2, amountCents: 5000049 };
const money = `$${NBSP}50.000`;

describe.each([
  [
    'transfersNotice',
    transfersNotice,
    `Se excluyó 1 transferencia entre fondos por ${money}.`,
    `Se excluyeron 2 transferencias entre fondos por ${money}.`,
  ],
  [
    'outsidePeriodMonthNotice',
    outsidePeriodMonthNotice,
    `1 gasto por ${money} tiene fecha fuera del mes de su periodo.`,
    `2 gastos por ${money} tienen fecha fuera del mes de su periodo.`,
  ],
  [
    'outsideAverageNotice',
    outsideAverageNotice,
    `1 gasto por ${money} no entra en el promedio porque su fecha no está entre las consideradas.`,
    `2 gastos por ${money} no entran en el promedio porque sus fechas no están entre las consideradas.`,
  ],
  [
    'otherMonthPeriodNotice',
    otherMonthPeriodNotice,
    `1 gasto del mes por ${money} pertenece a un periodo de otro mes.`,
    `2 gastos del mes por ${money} pertenecen a un periodo de otro mes.`,
  ],
  [
    'outsideRowAverageNotice',
    outsideRowAverageNotice,
    `1 gasto por ${money} quedó fuera de las filas porque su fecha no está en el mes de su periodo o es futura`,
    `2 gastos por ${money} quedaron fuera de las filas porque sus fechas no están en el mes de su periodo o son futuras`,
  ],
])('%s', (_name, notice, singular, plural) => {
  it('writes the singular and the plural with the amount in pesos', () => {
    expect(notice(one)).toBe(singular);
    expect(notice(two)).toBe(plural);
  });

  it('says nothing without expenses', () => {
    expect(notice({ count: 0, amountCents: 0 })).toBeNull();
  });
});

describe('excludedCategoriesNotice', () => {
  const plain = (text: string | null) => text?.replace(/\u00a0/g, ' ') ?? null;

  it.each([
    [0, 0, null],
    [1, 100, 'Se excluyó 1 gasto por $ 1 de las categorías que elegiste.'],
    [2, 200, 'Se excluyeron 2 gastos por $ 2 de las categorías que elegiste.'],
  ])('words %i expenses', (count, amountCents, text) => {
    expect(plain(excludedCategoriesNotice({ count, amountCents }))).toBe(text);
  });
});
