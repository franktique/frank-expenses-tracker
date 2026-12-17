import { parseDate, parseColombianAmount } from '../format';
import { totalBalanceOf } from '../balance';
import type {
  FeeType,
  StatementLine,
  ForeignSection,
} from '@/types/card-statements';
import type { Page, TextRow } from '../text-layout';
import {
  ReadError,
  amountDue,
  withKeys,
  sumCheck,
  requireMatch,
  sumOf,
  textOf,
  creditType,
  type Reader,
} from './common';

type RawLine = Omit<StatementLine, 'key'>;

const COL_MONTH_INSTALLMENT = 400;

function parseEntry(r: TextRow): RawLine | null {
  const [f, d, ...cells] = r.cells;
  if (!f || !d || !/^\d{2}\/\d{2}\/\d{4}$/.test(f.text)) return null;
  const date = parseDate(f.text);
  const amounts = cells.filter((c) => c.text.includes('$'));
  const base = {
    date,
    description: d.text,
    installment: null,
    installments: null,
    interest: 0,
    commission: 0,
    balance: 0,
    rate: null,
  };
  if (!amounts.length) throw new ReadError(`Renglón sin valor: "${r.text}"`);

  const inColumn = amounts.find((c) => c.x < COL_MONTH_INSTALLMENT);
  const first = parseColombianAmount(amounts[0].text);

  // Abonos y devoluciones vienen en negativo en la columna del movimiento.
  if (first < 0) {
    return {
      ...base,
      type: creditType(d.text),
      amount: -first,
      principal: 0,
    };
  }
  // Cargos del banco: sin columna "valor del movimiento".
  if (!inColumn) {
    const fee: FeeType = /seguro/i.test(d.text)
      ? 'insurance'
      : /manejo/i.test(d.text)
        ? 'handling_fee'
        : 'other';
    return { ...base, type: 'fee', fee, amount: first, principal: first };
  }
  const nm = /(\d+) de (\d+)/.exec(r.text);
  if (!nm || amounts.length < 3) {
    throw new ReadError(`No entendí el renglón "${r.text}"`);
  }
  const rate = /(\d+,\d+)\s*%/.exec(r.text);
  return {
    ...base,
    type: /avance/i.test(d.text) ? 'cash_advance' : 'purchase',
    amount: first,
    installment: +nm[1],
    installments: +nm[2],
    principal: parseColombianAmount(amounts[1].text),
    balance: parseColombianAmount(amounts[2].text),
    rate: rate ? Number(rate[1].replace(',', '.')) : null,
  };
}

/** Renglones "+Etiqueta: $valor" de la caja izquierda (pago mínimo). */
function minimumBox(cover: Page): Map<string, number> {
  const box = new Map<string, number>();
  for (const r of cover) {
    const left = r.cells.filter((c) => c.x < 310);
    const label = /^\+\s*(.+?):$/.exec(left[0]?.text ?? '');
    if (label && left[1]) {
      box.set(label[1].toLowerCase(), parseColombianAmount(left[1].text));
    }
  }
  return box;
}

function foreignSections(pages: Page[]): ForeignSection[] {
  const text = textOf(pages);
  const sections: ForeignSection[] = [];
  if (/Extracto Crédito/i.test(text)) {
    const cells = pages
      .filter((p) => p.some((r) => /Extracto Crédito/i.test(r.text)))
      .flatMap((p) => p.flatMap((r) => r.cells))
      .filter((c) => c.x < 310);
    const caption = cells.find((c) => /^Tu pago es:/.test(c.text));
    const amount = cells.find(
      (c) => caption && c.text.startsWith('$') && Math.abs(c.y - caption.y) < 5
    );
    const dueDate =
      /Paga antes del[\s\S]{0,60}?(\d{2} [a-z]{3}\.? \d{4})/i.exec(text);
    sections.push({
      type: 'loan',
      label: 'Crédito de consumo',
      amount: amount ? parseColombianAmount(amount.text) : null,
      dueDate: dueDate ? tryDate(dueDate[1]) : null,
    });
  }
  if (/CUENTA DE AHORROS/.test(text)) {
    sections.push({
      type: 'savings',
      label: 'Cuenta de ahorros',
      amount: null,
      dueDate: null,
    });
  }
  return sections;
}

function tryDate(t: string): string | null {
  try {
    return parseDate(t);
  } catch {
    return null;
  }
}

/** Claves de la caja de la carátula donde el banco puede imprimir el saldo total. */
const PRINTED_BALANCE_KEYS = ['saldo total', 'deuda total', 'saldo a la fecha'];
const BALANCE_IN_COVER = /saldo total(?: a la fecha)?:?\s*\$\s*([\d.]+,\d{2})/i;

export const falabellaReader: Reader = {
  recognizes: (pages) => /Tarjeta de Crédito CMR/i.test(textOf(pages)),
  read: (pages) => {
    const cover = pages[0];
    const text = textOf([cover]);
    const dates = requireMatch(
      text,
      /(\d{1,2} [a-z]{3}\.? \d{4}) al (\d{1,2} [a-z]{3}\.? \d{4})/i,
      'el período facturado'
    );
    const dueDate =
      /(\d{1,2} [a-z]{3}\.? \d{4})(?=\s+\d{1,2} [a-z]{3}\.? \d{4} al)/i.exec(
        text
      ) ?? /^(\d{1,2} [a-z]{3}\.? \d{4})$/im.exec(text);
    const number = requireMatch(
      text,
      /\d{4} \d{2}\*\* \*{4} (\d{4})/,
      'el número de la tarjeta'
    );
    const holder = requireMatch(
      text,
      /^(.+?) Número de tu Tarjeta/m,
      'el titular'
    )[1];
    const totals = requireMatch(
      text,
      /pago mínimo es:\s*\$\s*([\d.]+,\d{2}).*pago total es:\s*\$\s*([\d.]+,\d{2})/,
      'el pago mínimo'
    );
    const minimumPayment = parseColombianAmount(totals[1]);
    const cutoff = parseDate(dates[2]);

    const tablePages = pages.filter((p) =>
      p.some((r) => /Detalle de tus movimientos/.test(r.text))
    );
    // Los movimientos pueden seguir en otra página antes de "Información importante".
    const start = pages.indexOf(tablePages[0]);
    const until = pages.findIndex((p) =>
      p.some((r) => /^Información importante$/.test(r.text))
    );
    if (start < 0) throw new ReadError('No encontré los movimientos');
    const rawLines = pages
      .slice(start, until > start ? until : start + 1)
      .flatMap((p) => p.map(parseEntry))
      .filter((l): l is RawLine => l !== null);

    const box = minimumBox(cover);
    const fromBox = (k: string) => box.get(k) ?? 0;

    // El interés solo aparece en el resumen: se vuelve una línea propia.
    const summaryOnly: [string, FeeType, StatementLine['type'], string][] = [
      ['intereses corrientes', 'interest', 'fee', 'Intereses corrientes'],
      ['intereses mora', 'late_interest', 'late', 'Intereses de mora'],
      [
        'saldo en mora',
        'overdue_balance',
        'late',
        'Saldo en mora del mes anterior',
      ],
    ];
    for (const [password, fee, type, description] of summaryOnly) {
      const amount = fromBox(password);
      if (amount > 0) {
        rawLines.push({
          type,
          fee,
          date: cutoff,
          description,
          amount,
          installment: null,
          installments: null,
          principal: amount,
          interest: 0,
          commission: 0,
          balance: 0,
          rate: null,
        });
      }
    }

    const lines = withKeys(rawLines);
    const purchases = lines.filter(
      (l) => l.type === 'purchase' || l.type === 'cash_advance'
    );
    const insurance = lines.filter((l) => l.fee === 'insurance');

    const computedBalance = totalBalanceOf({ minimumPayment, lines });
    const coverBalance = BALANCE_IN_COVER.exec(text);
    const printedBalance =
      PRINTED_BALANCE_KEYS.map((k) => box.get(k)).find(
        (v): v is number => v !== undefined
      ) ?? (coverBalance ? parseColombianAmount(coverBalance[1]) : undefined);
    const balance =
      printedBalance === undefined
        ? computedBalance
        : {
            totalBalance: printedBalance,
            totalBalanceSource: 'printed' as const,
          };

    return {
      bank: 'falabella',
      holder,
      lastFour: number[1],
      numbers: [number[1]],
      start: parseDate(dates[1]),
      cutoff,
      dueDate: dueDate ? parseDate(dueDate[1]) : null,
      minimumPayment,
      totalPayment: parseColombianAmount(totals[2]),
      ...balance,
      status: null,
      lines,
      sumChecks: [
        sumCheck(
          'Compras y cuotas del mes',
          sumOf(purchases, (l) => l.principal),
          fromBox('deuda a pagar este mes') + fromBox('avances')
        ),
        sumCheck(
          'Seguros',
          sumOf(insurance, (l) => l.principal),
          fromBox('seguro de vida deudor')
        ),
        sumCheck('Pago mínimo', sumOf(lines, amountDue), minimumPayment),
        ...(printedBalance === undefined
          ? []
          : [
              sumCheck(
                'Saldo total',
                computedBalance.totalBalance,
                printedBalance
              ),
            ]),
      ],
      foreignSections: foreignSections(pages),
    };
  },
};
