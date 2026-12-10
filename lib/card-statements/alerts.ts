import type {
  Alert,
  StoredStatement,
  StatementLine,
} from '@/types/card-statements';
import { daysBetween, shortDate, formatPesos } from './format';

/** Cuántos cortes han pasado desde la compra, contando el primero. */
export function expectedInstallment(date: string, cutoff: string): number {
  const day = +cutoff.slice(8, 10);
  const months =
    (+cutoff.slice(0, 4) - +date.slice(0, 4)) * 12 +
    (+cutoff.slice(5, 7) - +date.slice(5, 7));
  return months + (+date.slice(8, 10) <= day ? 1 : 0);
}

export const monthlyRate = (annualRate: number) =>
  Math.pow(1 + annualRate / 100, 1 / 12) - 1;

/** Interés que se pagará hasta terminar, con abonos iguales a capital. */
export function totalInterest(
  amount: number,
  installments: number,
  monthly: number
): number {
  return (amount * monthly * (installments + 1)) / 2;
}

/** Avisos que dependen solo de la línea. */
export function lineAlerts(l: StatementLine, e: StoredStatement): Alert[] {
  if (l.type === 'late') {
    if (l.fee === 'overdue_balance') {
      const hasPayment = e.lines.some((x) => x.type === 'payment');
      return [
        {
          type: 'overdue_balance',
          serious: true,
          text: hasPayment
            ? 'El banco dice que el mes pasado quedó una parte sin pagar.'
            : 'El banco no registra ningún pago en este extracto. Si pagaste, pide que lo apliquen.',
        },
      ];
    }
    return [
      {
        type: 'late',
        serious: true,
        text: 'Interés por pagar tarde. Se evita pagando antes de la fecha límite.',
      },
    ];
  }
  if (l.type !== 'purchase' && l.type !== 'cash_advance') return [];

  const alerts: Alert[] = [];
  const { installment, installments } = l;

  if (/^compra (inter)?nacional$/i.test(l.description.trim())) {
    alerts.push({
      type: 'unnamed_merchant',
      serious: true,
      text: 'El banco no dice en qué comercio fue.',
    });
  }
  if (installment && installments && installments > 1) {
    const expected = expectedInstallment(l.date, e.cutoff);
    if (Math.abs(installment - expected) >= 2) {
      alerts.push({
        type: 'wrong_installment',
        serious: true,
        text: `Por la fecha debería ir en la cuota ${expected} de ${installments}, y cobran la ${installment}.`,
      });
    }
    if (installment === 1) {
      // Nu imprime la tasa mensual; los demás, efectiva anual.
      const monthly =
        l.rate === null
          ? null
          : e.bank === 'nu'
            ? l.rate / 100
            : monthlyRate(l.rate);
      alerts.push({
        type: 'deferred',
        serious: false,
        text:
          `Quedó a ${installments} cuotas.` +
          (monthly
            ? ` Terminarla de pagar así cuesta unos ${formatPesos(Math.round(totalInterest(l.amount, installments, monthly) / 1000) * 1000)} en intereses.`
            : ''),
      });
    }
  }
  if (l.interest > 0) {
    if (installments === 1) {
      alerts.push({
        type: 'high_interest',
        serious: true,
        text: `Cobran ${formatPesos(l.interest)} de interés por una compra a 1 cuota.`,
      });
    } else if (l.rate !== null && e.bank === 'nu') {
      // En la cuota 2 Nu cobra también el interés del primer mes.
      const months = installment === 2 ? 2 : 1;
      const expected = ((l.balance + l.principal) * l.rate * months) / 100;
      if (l.interest > expected * 1.15 + 100) {
        alerts.push({
          type: 'high_interest',
          serious: true,
          text: `Cobran ${formatPesos(l.interest)} de interés; a la tasa impresa serían ${formatPesos(expected)}.`,
        });
      }
    }
  }
  return alerts;
}

/** El mismo cobro dos veces en uno o dos días. */
export function doubleChargeText(dates: string[], registered: number): string {
  const distinct = [...new Set(dates)].sort();
  const when =
    distinct.length === 1
      ? `el ${shortDate(distinct[0])}`
      : `entre el ${shortDate(distinct[0])} y el ${shortDate(distinct[distinct.length - 1])}`;
  const owned =
    registered === 0
      ? 'no registraste ninguno'
      : registered === 1
        ? 'registraste 1'
        : `registraste ${registered}`;
  return `Cobrado ${dates.length} veces ${when}, y tú ${owned}.`;
}

export const almostSameDay = (a: string, b: string) =>
  Math.abs(daysBetween(a, b)) <= 1;

const FIXED_FEES = ['handling_fee', 'insurance', 'other'];

/** Nombre sin fechas ni números, que cambian de un mes a otro. */
const feeName = (l: StatementLine) =>
  l.description
    .normalize('NFD')
    .replace(/[^a-zA-Z]+/g, ' ')
    .trim()
    .toLowerCase();

/** Un cobro del banco que antes no hacía, o que subió más de 20 %. */
export function feeAlert(
  l: StatementLine,
  previous: StatementLine[][]
): Alert | null {
  if (l.type !== 'fee' || !FIXED_FEES.includes(l.fee ?? '')) return null;
  if (!previous.length) return null;
  const same = previous.flatMap((lines) =>
    lines.filter(
      (x) => x.type === 'fee' && x.fee === l.fee && feeName(x) === feeName(l)
    )
  );
  const before = Math.max(0, ...same.map((x) => x.amount));
  if (before > 0 && l.amount <= before * 1.2) return null;
  return {
    type: 'new_fee',
    serious: true,
    text: same.length
      ? `Subió: antes te cobraban hasta ${formatPesos(before)}.`
      : previous.length === 1
        ? 'No te lo cobraban en el extracto anterior.'
        : `No te lo cobraban en los ${previous.length} extractos anteriores.`,
  };
}
