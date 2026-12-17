import { parseDate, parseColombianAmount } from '../format';
import type { StatementLine } from '@/types/card-statements';
import type { Page, TextRow } from '../text-layout';
import {
  ReadError,
  REFUND_WORD,
  amountDue,
  withKeys,
  sumCheck,
  requireMatch,
  sumOf,
  textOf,
  type Reader,
} from './common';

// Columnas de la tabla de Nu (borde izquierdo, en puntos PDF).
const COL = { date: 97, desc: 136, amount: 191, installments: 238, month: 275 };
const COL_INTEREST = { rate: 324, interest: 350, total: 403, balance: 467 };
const FOOTER_Y = 100;

const near = (x: number, col: number, margin = 12) =>
  Math.abs(x - col) < margin;

function cell(r: TextRow, col: number, margin?: number): string | null {
  return r.cells.find((c) => near(c.x, col, margin))?.text ?? null;
}

function readAmount(r: TextRow, col: number, what: string): number {
  const t = cell(r, col);
  if (t === null) {
    throw new ReadError(`Falta ${what} en el renglón "${r.text}"`);
  }
  return parseColombianAmount(t);
}

const ENTRY_START = /^\d{2} [A-Z]{3}( \d{4})?$/;

type RawLine = Omit<StatementLine, 'key'>;

/** Un movimiento ocupa 1 a 5 renglones: el primero trae montos. */
function parseEntries(page: Page): RawLine[] {
  const lines: RawLine[] = [];
  const startIndexes: number[] = [];
  page.forEach((r, i) => {
    const c = r.cells[0];
    if (near(c.x, COL.date, 6) && ENTRY_START.test(c.text) && r.y > FOOTER_Y) {
      startIndexes.push(i);
    }
  });

  startIndexes.forEach((startIndex, n) => {
    const r = page[startIndex];
    const end = startIndexes[n + 1] ?? page.length;
    // Los renglones de un mismo movimiento van a menos de 30 puntos.
    const rest = page
      .slice(startIndex + 1, end)
      .filter((x) => r.y - x.y < 30 && x.y > FOOTER_Y);

    let date = r.cells[0].text;
    if (!/\d{4}$/.test(date)) {
      const year = rest
        .map((x) => x.cells[0])
        .find((c) => /^\d{4}$/.test(c.text));
      if (!year) throw new ReadError(`Falta el año de "${r.text}"`);
      date = `${date} ${year.text}`;
    }
    const description = joinDescription([
      cell(r, COL.desc, 20) ?? '',
      ...rest.map((x) => cell(x, COL.desc, 20) ?? ''),
    ]);
    const amount = readAmount(r, COL.amount, 'el valor');

    if (/^Pago$/i.test(description)) {
      lines.push({
        type: 'payment',
        date: parseDate(date),
        description: 'Pago a la tarjeta',
        amount,
        installment: null,
        installments: null,
        principal: 0,
        interest: 0,
        commission: 0,
        balance: 0,
        rate: null,
      });
      return;
    }

    if (amount < 0 || REFUND_WORD.test(description)) {
      const ofMonth = cell(r, COL.month);
      lines.push({
        type: 'refund',
        date: parseDate(date),
        description,
        amount: Math.abs(amount),
        installment: null,
        installments: null,
        // Solo cuenta si el banco la resta de lo que cobra este mes.
        principal: ofMonth ? Math.min(0, parseColombianAmount(ofMonth)) : 0,
        interest: 0,
        commission: 0,
        balance: 0,
        rate: null,
      });
      return;
    }

    const installments = cell(r, COL.installments);
    const nm = installments ? /^(\d+) de (\d+)$/.exec(installments) : null;
    const rate = cell(r, COL_INTEREST.rate)?.replace(/[%↓\s]/g, '');
    const commission = rest.some((x) => /cambio de moneda/i.test(x.text))
      ? rest
          .map((x) => cell(x, COL_INTEREST.total))
          .filter((t): t is string => t !== null)
          .map(parseColombianAmount)[0]
      : 0;
    if (commission === undefined) {
      throw new ReadError(`Falta la comisión de "${description}"`);
    }

    lines.push({
      type: /retiro en efectivo|avance/i.test(description)
        ? 'cash_advance'
        : 'purchase',
      date: parseDate(date),
      description,
      amount,
      installment: nm ? +nm[1] : 1,
      installments: nm ? +nm[2] : 1,
      principal: readAmount(r, COL.month, 'el valor del mes'),
      interest: readAmount(r, COL_INTEREST.interest, 'el interés'),
      commission,
      balance: readAmount(r, COL_INTEREST.balance, 'el saldo'),
      rate: rate ? Number(rate) : null,
      // Nu deja la columna Cuotas vacía en lo que ya se abonó antes del corte.
      prepaid: nm ? undefined : true,
    });
  });
  return lines;
}

/** Nu corta palabras a 15 letras: "Merpago*Mercad" + "olibre". */
function joinDescription(parts: string[]): string {
  return parts
    .filter(Boolean)
    .reduce(
      (s, p) =>
        !s ? p : /^[a-z]/.test(p) && s.includes('*') ? s + p : `${s} ${p}`,
      ''
    );
}

/**
 * Valor del resumen. Nu imprime etiqueta y monto con 1-2 puntos de diferencia
 * de altura, a veces en otro orden: se empareja por cercanía, no por renglón.
 */
function summary(cover: Page, label: string): number {
  const cells = cover.flatMap((r) => r.cells).filter((c) => c.x > 290);
  const caption = cells.find((c) => c.text === label);
  if (!caption) throw new ReadError(`No encontré "${label}" en el resumen`);
  const amount = cells.find(
    (c) => c.x > 400 && c.text.includes('$') && Math.abs(c.y - caption.y) < 4
  );
  if (!amount) throw new ReadError(`"${label}" no tiene valor`);
  return Math.abs(parseColombianAmount(amount.text.replace('+', '')));
}

export const nuReader: Reader = {
  recognizes: (pages) => /Nu Financiera|Nu Colombia/.test(textOf(pages)),
  read: (pages) => {
    const cover = pages[0];
    const text = textOf([cover]);

    const dates = requireMatch(
      text,
      /(\d{2} [A-Z]{3} \d{4}) (\d{2} [A-Z]{3} \d{4}) (\d{2} [A-Z]{3} \d{4}) -/,
      'las fechas'
    );
    const numbers = [...text.matchAll(/(?:•\s*){4}(\d{4})/g)].map((m) => m[1]);
    if (!numbers.length)
      throw new ReadError('No encontré el número de la tarjeta');
    const holder = requireMatch(
      text,
      /^(.+?) (?:CC \d+ )?Tus tarjetas/m,
      'el titular'
    )[1];

    const lines = withKeys(pages.slice(1).flatMap(parseEntries));
    const purchases = lines.filter((l) => l.type !== 'payment');
    const unpaid = purchases.filter((l) => !l.prepaid);

    const monthDebt = summary(cover, 'Deuda a pagar este mes');
    const interestTotal = summary(cover, 'Intereses');
    const conversion = summary(cover, 'Cargos por conversión');
    const minimumPayment = summary(cover, 'PAGO MÍNIMO');
    const remaining = summary(cover, 'Deuda restante');

    return {
      bank: 'nu',
      holder,
      lastFour: numbers[0],
      numbers,
      start: parseDate(dates[3]),
      cutoff: parseDate(dates[2]),
      dueDate: parseDate(dates[1]),
      minimumPayment,
      totalPayment: minimumPayment + remaining,
      totalBalance: minimumPayment + remaining,
      totalBalanceSource: 'computed',
      status: null,
      lines,
      sumChecks: [
        sumCheck(
          'Compras y cuotas del mes',
          sumOf(purchases, (l) => l.principal),
          monthDebt
        ),
        sumCheck(
          'Intereses',
          sumOf(purchases, (l) => l.interest),
          interestTotal
        ),
        sumCheck(
          'Cambio de moneda',
          sumOf(purchases, (l) => l.commission),
          conversion
        ),
        sumCheck('Pago mínimo', sumOf(unpaid, amountDue), minimumPayment),
      ],
      foreignSections: [],
    };
  },
};
