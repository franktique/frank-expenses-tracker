'use client';

import { shortDate, formatPesos } from '@/lib/card-statements/format';
import { statementName, cardName } from '@/lib/card-statements/links';
import { cn } from '@/lib/utils';
import type {
  StoredStatement,
  RegisteredExpense,
  ReconciledLine,
  AppCard,
} from '@/types/card-statements';

/** Dónde quedó registrado un gasto, en palabras. */
export function placeOf(g: RegisteredExpense, cards: AppCard[]): string {
  if (g.method === 'cash') return 'como efectivo';
  if (g.method === 'debit') return 'como débito';
  const t = cards.find((x) => x.id === g.creditCardId);
  return t ? `en ${cardName(t.bank, t.lastFour)}` : 'sin decir en qué tarjeta';
}

/** La prueba de por qué esta línea está donde está. */
function evidence(l: ReconciledLine, cards: AppCard[]): string[] {
  const texts = l.alerts.map((a) => a.text);
  const [g] = l.expenses;
  if (l.decision === 'correct' && l.verdict !== 'matches') {
    texts.push('La marcaste como correcta.');
  }
  if (l.candidate) {
    const x = l.candidate;
    texts.push(
      `Tienes "${x.description}", ${formatPesos(x.amount)}, ${shortDate(x.date)}, ${placeOf(x, cards)}. ¿Es este?`
    );
  }
  if (!g) return texts;
  const registered = `"${g.description}", ${formatPesos(g.amount)}, ${shortDate(g.date)}`;
  switch (l.verdict) {
    case 'wrong_card':
    case 'wrong_payment_method':
      texts.push(
        `${l.amountOnly ? 'Con otro nombre, la' : 'La'} registraste ${placeOf(g, cards)}: ${registered}.`
      );
      break;
    case 'different_amount':
      texts.push(
        `Registraste ${registered}: ${formatPesos(Math.abs(l.line.amount - g.amount))} ${g.amount < l.line.amount ? 'menos' : 'más'}.`
      );
      break;
    case 'matches':
      texts.push(
        l.expenses.length > 1
          ? `Repartida en ${l.expenses.length} gastos tuyos: ${l.expenses.map((x) => `"${x.description}"`).join(' y ')}.`
          : l.amountOnly
            ? `Coincide el valor y la fecha, pero la llamaste ${registered}.`
            : `Registrada: ${registered}, en ${g.period}.`
      );
      break;
    case 'payment':
      texts.push(`Registrado: ${registered}.`);
      break;
  }
  return texts;
}

export function LineRow({
  l,
  statement,
  cards,
  actions,
}: {
  l: ReconciledLine;
  statement: StoredStatement;
  cards: AppCard[];
  actions?: React.ReactNode;
}) {
  const { line } = l;
  const inYourFavor = line.type === 'payment' || line.type === 'refund';
  const inInstallments = (line.installments ?? 1) > 1;
  const proofs = evidence(l, cards);
  const hasNotes = inInstallments || line.prepaid || proofs.length > 0;
  return (
    <li
      data-row={`${l.statementId}#${line.key}`}
      className="grid grid-cols-[3.25rem_minmax(0,1fr)_auto] items-baseline gap-x-3 px-3 py-3 sm:px-4 [@container(min-width:42rem)]:grid-cols-[3.25rem_minmax(0,1fr)_auto_7rem] [@container(min-width:42rem)]:items-center [@container(min-width:42rem)]:gap-x-4"
    >
      <span className="text-sm tabular-nums text-muted-foreground">
        {shortDate(line.date)}
      </span>
      <div className="min-w-0">
        <p className="break-words font-medium">
          {line.description}
          <span className="block text-sm font-normal text-muted-foreground [@container(min-width:56rem)]:ml-2 [@container(min-width:56rem)]:inline">
            {statementName(statement)}
          </span>
        </p>
      </div>
      <span
        className={cn(
          'whitespace-nowrap text-right font-medium tabular-nums [@container(min-width:42rem)]:col-start-4 [@container(min-width:42rem)]:row-[1/span_2] [@container(min-width:42rem)]:self-center',
          inYourFavor && 'text-emerald-700 dark:text-emerald-400'
        )}
      >
        {inYourFavor
          ? `-${formatPesos(line.amount)}`
          : formatPesos(line.prepaid ? line.amount : l.amountDue)}
      </span>
      {hasNotes && (
        <div className="col-span-3 mt-1 max-w-2xl space-y-0.5 text-sm text-muted-foreground sm:col-[2/4] [@container(min-width:42rem)]:col-[2/3] [@container(min-width:42rem)]:row-start-2">
          {inInstallments && (
            <p className="tabular-nums">
              Cuota {line.installment} de {line.installments} de una compra de{' '}
              {formatPesos(line.amount)}
              {line.interest > 0 &&
                `, con ${formatPesos(line.interest)} de interés`}
            </p>
          )}
          {line.prepaid && <p>Ya la habías abonado antes del corte.</p>}
          {proofs.map((t) => (
            <p key={t}>{t}</p>
          ))}
        </div>
      )}
      {actions && <RowActions>{actions}</RowActions>}
    </li>
  );
}

/** Los botones de una fila: debajo en el teléfono, al lado en pantalla grande. */
export function RowActions({ children }: { children: React.ReactNode }) {
  return (
    <div className="col-span-3 mt-2 flex flex-wrap gap-1 empty:hidden sm:col-[2/4] sm:gap-2 [@container(min-width:42rem)]:col-[3/4] [@container(min-width:42rem)]:row-[1/span_2] [@container(min-width:42rem)]:mt-0 [@container(min-width:42rem)]:justify-end [@container(min-width:42rem)]:self-center">
      {children}
    </div>
  );
}
