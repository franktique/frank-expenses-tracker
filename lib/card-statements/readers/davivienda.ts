import { parseDate, parseEnglishAmount } from '../format';
import { totalBalanceOf } from '../balance';
import type { FeeType, StatementLine } from '@/types/card-statements';
import type { Page } from '../text-layout';
import {
  REFUND_WORD,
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

const MONEY = '\\$\\s*([\\d,]+)';
const ENTRY = new RegExp(
  `^(\\d{2}[A-Za-z]{3}\\d{4}) (.+?) (-?)\\s*${MONEY} (\\d+) de (\\d+) ${MONEY} ${MONEY} ${MONEY} \\d+ \\d+ ([\\d.]+)$`
);
const OTHER_FEE = new RegExp(
  `^(\\d{2}[A-Za-z]{3}\\d{4}) (.+?) \\d{8} ${MONEY}$`
);

/** Etiquetas del saldo total, en el orden en que se prueban. */
const PRINTED_BALANCE_LABELS = [
  'Saldo total',
  'Deuda total',
  'Saldo a la fecha',
];

/** Empieza con fecha y trae un valor: es un movimiento, se entienda o no. */
const STARTS_WITH_DATE = /^\d{2}[A-Za-z]{3}\d{4}\b/;

function parseEntries(pages: Page[]): {
  lines: RawLine[];
  /** Suma de los renglones que no calzan con ningún formato conocido. */
  unread: number | null;
} {
  const lines: RawLine[] = [];
  let unread: number | null = null;
  for (const r of pages.flat()) {
    const m = ENTRY.exec(r.text);
    if (m) {
      const [, f, desc, minus, amount, n, total, interest, due, balance, rate] =
        m;
      const isInterest = /^INTERES/i.test(desc);
      const isLate = /MORA/i.test(desc);
      const base: RawLine = {
        type: 'purchase',
        date: parseDate(f),
        description: desc,
        amount: parseEnglishAmount(amount),
        installment: +n,
        installments: +total,
        principal: parseEnglishAmount(due),
        interest: 0,
        reportedInterest: parseEnglishAmount(interest),
        commission: 0,
        balance: parseEnglishAmount(balance),
        rate: Number(rate) || null,
      };
      if (isInterest) {
        lines.push({
          ...base,
          type: isLate ? 'late' : 'fee',
          fee: isLate ? 'late_interest' : 'interest',
          description: isLate ? 'Intereses de mora' : 'Intereses corrientes',
          installment: null,
          installments: null,
          reportedInterest: undefined,
        });
      } else if (
        minus ||
        (+total === 0 &&
          (/^(ABONO|PAGO)\b/i.test(desc) || REFUND_WORD.test(desc)))
      ) {
        lines.push({
          ...base,
          type: creditType(desc),
          principal: 0,
          installment: null,
          installments: null,
        });
      } else {
        lines.push({
          ...base,
          type: /^AVANCE|RETIRO/i.test(desc) ? 'cash_advance' : 'purchase',
        });
      }
      continue;
    }
    const o = OTHER_FEE.exec(r.text);
    if (o) {
      const amount = parseEnglishAmount(o[3]);
      const fee: FeeType = /seguro/i.test(o[2])
        ? 'insurance'
        : /manejo/i.test(o[2])
          ? 'handling_fee'
          : 'other';
      lines.push({
        type: 'fee',
        fee,
        date: parseDate(o[1]),
        description: o[2],
        amount,
        installment: null,
        installments: null,
        principal: amount,
        interest: 0,
        commission: 0,
        balance: 0,
        rate: null,
      });
      continue;
    }
    if (STARTS_WITH_DATE.test(r.text)) {
      const amount = new RegExp(MONEY).exec(r.text);
      if (amount) unread = (unread ?? 0) + parseEnglishAmount(amount[1]);
    }
  }
  return { lines, unread };
}

export const daviviendaReader: Reader = {
  recognizes: (pages) =>
    /Banco Davivienda/.test(textOf(pages)) &&
    /Detalle pago mínimo/.test(textOf(pages)),
  read: (pages) => {
    const text = textOf([pages[0]]);
    const range = requireMatch(
      text,
      /(\d{2}\/[A-Za-z]{3}\/\d{4}) - (\d{2}\/[A-Za-z]{3}\/\d{4})/,
      'el periodo de facturación'
    );
    const cutoff = parseDate(range[2]);
    const number = requireMatch(
      text,
      /\d{4} \*{4} \*{4} (\d{4})/,
      'el número de la tarjeta'
    )[1];

    // Caja izquierda: "Saldo en mora $100,000 Saldo mes anterior $200,000".
    const leftText = pages[0]
      .map((r) =>
        r.cells
          .filter((c) => c.x < 320)
          .map((c) => c.text)
          .join(' ')
      )
      .join('\n');
    const printedBox = (label: string) => {
      const m = new RegExp(`^\\+?${label} ${MONEY}$`, 'm').exec(leftText);
      return m ? parseEnglishAmount(m[1]) : null;
    };
    const box = (label: string) => printedBox(label) ?? 0;
    const minimumPayment = parseEnglishAmount(
      requireMatch(
        leftText,
        new RegExp(`^Pago mínimo ${MONEY}$`, 'm'),
        'el pago mínimo'
      )[1]
    );
    const totalPayment = parseEnglishAmount(
      requireMatch(text, new RegExp(`Pago total ${MONEY}`), 'el pago total')[1]
    );

    const holder = requireMatch(
      text,
      /\d{2}\/[A-Za-z]{3}\/\d{4} - \d{2}\/[A-Za-z]{3}\/\d{4}\n(.+)/,
      'el titular'
    )[1];
    const dueDateText = /(\d{2}\/[A-Za-z]{3}\/\d{4})(?! -)(?!.*- )/.exec(
      text
        .split('Información de tarjeta')[0]
        .split('Fecha límite de pago')[1] ?? ''
    );
    const status = /\n(Bloqueada|Cancelada)\n/i.exec(text)?.[1] ?? null;

    const { lines: rawLines, unread } = parseEntries(pages);
    const late = box('Saldo en mora');
    if (late > 0) {
      rawLines.push({
        type: 'late',
        fee: 'overdue_balance',
        date: parseDate(range[1]),
        description: 'Saldo en mora del mes anterior',
        amount: late,
        installment: null,
        installments: null,
        principal: late,
        interest: 0,
        commission: 0,
        balance: 0,
        rate: null,
      });
    }
    const lines = withKeys(rawLines);
    const purchases = lines.filter(
      (l) => l.type === 'purchase' || l.type === 'cash_advance'
    );
    const computedBalance = totalBalanceOf({ minimumPayment, lines });
    const printedBalance = PRINTED_BALANCE_LABELS.map((label) =>
      printedBox(label)
    ).find((v): v is number => v !== null);
    const balance =
      printedBalance === undefined
        ? computedBalance
        : {
            totalBalance: printedBalance,
            totalBalanceSource: 'printed' as const,
          };
    const fees = lines.filter((l) => l.type === 'fee' || l.type === 'late');

    return {
      bank: 'davivienda',
      holder,
      lastFour: number,
      numbers: [number],
      start: parseDate(range[1]),
      cutoff,
      dueDate: dueDateText ? parseDate(dueDateText[1]) : null,
      minimumPayment,
      totalPayment,
      ...balance,
      status,
      lines,
      sumChecks: [
        sumCheck(
          'Compras y cuotas del mes',
          sumOf(purchases, (l) => l.principal),
          box('Cuota compras del mes') +
            box('Cuota compras anteriores') +
            box('Cuota avances del mes') +
            box('Cuota avances anteriores')
        ),
        sumCheck(
          'Intereses y cargos',
          sumOf(fees, (l) => l.principal),
          late +
            box('Cuota de manejo') +
            box('Intereses corrientes del mes') +
            box('Intereses de mora') +
            box('Otros cargos')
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
        // Un renglón raro puede no mover los totales: se avisa igual.
        ...(unread === null
          ? []
          : [
              {
                name: 'Renglones que no entendí',
                computed: 0,
                printed: unread,
                matches: false,
              },
            ]),
      ],
      foreignSections: [],
    };
  },
};
