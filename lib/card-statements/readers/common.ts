import { toCents } from '../format';
import type {
  SumCheck,
  ParsedStatement,
  StatementLine,
} from '@/types/card-statements';
import type { Page } from '../text-layout';

/** Los bancos redondean cada renglón: hasta $10 por extracto es redondeo. */
export const SUM_TOLERANCE = 10;

export class ReadError extends Error {}

export interface Reader {
  recognizes: (pages: Page[]) => boolean;
  read: (pages: Page[]) => ParsedStatement;
}

export function sumCheck(
  name: string,
  computed: number,
  printed: number
): SumCheck {
  return {
    name,
    computed: toCents(computed),
    printed: toCents(printed),
    matches: Math.abs(computed - printed) <= SUM_TOLERANCE,
  };
}

export const sumOf = <T>(xs: T[], f: (x: T) => number) =>
  toCents(xs.reduce((s, x) => s + f(x), 0));

export const REFUND_WORD =
  /devoluci[oó]n(es)?|reversi[oó]n|reverso|anulaci[oó]n|reintegro|contracargo/i;

/** Un abono es tu pago solo si el banco lo llama así; lo demás es plata devuelta. */
export function creditType(description: string): 'payment' | 'refund' {
  if (REFUND_WORD.test(description)) return 'refund';
  return /\b(pago|abono|recaudo|pse|transferencia|consignacion)\b/i.test(
    description
  )
    ? 'payment'
    : 'refund';
}

/** Lo que una línea pone en el pago del mes. */
export function amountDue(l: StatementLine): number {
  if (l.type === 'payment' || l.prepaid) return 0;
  return toCents(l.principal + l.interest + l.commission);
}

/** Da a cada línea una llave que no cambia si se vuelve a subir el PDF. */
export function withKeys(lines: Omit<StatementLine, 'key'>[]): StatementLine[] {
  const seen = new Map<string, number>();
  return lines.map((l) => {
    const base = [l.type, l.date, l.description.toLowerCase(), l.amount].join(
      '|'
    );
    const n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    return { ...l, key: n === 1 ? base : `${base}|${n}` };
  });
}

export function textOf(pages: Page[]): string {
  return pages.map((p) => p.map((r) => r.text).join('\n')).join('\n');
}

export function requireMatch(
  text: string,
  pattern: RegExp,
  what: string
): RegExpExecArray {
  const m = pattern.exec(text);
  if (!m) throw new ReadError(`No encontré ${what} en el extracto`);
  return m;
}
