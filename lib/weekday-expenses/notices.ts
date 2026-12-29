import { centsToPesos, formatPesos } from '@/lib/weekday-expenses/money';
import type { CountedAmount } from '@/types/weekday-expenses';

type Wording = (count: number, money: string) => string;

const notice =
  (singular: Wording, plural: Wording) =>
  ({ count, amountCents }: CountedAmount): string | null => {
    if (count === 0) return null;
    const wording = count === 1 ? singular : plural;
    return wording(count, formatPesos(centsToPesos(amountCents)));
  };

export const transfersNotice = notice(
  (n, money) => `Se excluyó ${n} transferencia entre fondos por ${money}.`,
  (n, money) => `Se excluyeron ${n} transferencias entre fondos por ${money}.`
);

export const excludedCategoriesNotice = notice(
  (n, money) =>
    `Se excluyó ${n} gasto por ${money} de las categorías que elegiste.`,
  (n, money) =>
    `Se excluyeron ${n} gastos por ${money} de las categorías que elegiste.`
);

export const outsidePeriodMonthNotice = notice(
  (n, money) =>
    `${n} gasto por ${money} tiene fecha fuera del mes de su periodo.`,
  (n, money) =>
    `${n} gastos por ${money} tienen fecha fuera del mes de su periodo.`
);

export const outsideAverageNotice = notice(
  (n, money) =>
    `${n} gasto por ${money} no entra en el promedio porque su fecha no está entre las consideradas.`,
  (n, money) =>
    `${n} gastos por ${money} no entran en el promedio porque sus fechas no están entre las consideradas.`
);

export const otherMonthPeriodNotice = notice(
  (n, money) =>
    `${n} gasto del mes por ${money} pertenece a un periodo de otro mes.`,
  (n, money) =>
    `${n} gastos del mes por ${money} pertenecen a un periodo de otro mes.`
);

/** The line under the breakdown table. */
export const outsideRowAverageNotice = notice(
  (n, money) =>
    `${n} gasto por ${money} quedó fuera de las filas porque su fecha no está en el mes de su periodo o es futura`,
  (n, money) =>
    `${n} gastos por ${money} quedaron fuera de las filas porque sus fechas no están en el mes de su periodo o son futuras`
);
