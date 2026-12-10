'use client';

import { isPending, isPendingLeftover } from '@/lib/card-statements/matching';
import { formatPesos } from '@/lib/card-statements/format';
import { statementName, dueByCategory } from '@/lib/card-statements/links';
import { dueLabel } from './due-label';
import { useCountUp } from './use-count-up';
import { cn } from '@/lib/utils';
import type { ReconciliationResponse } from '@/types/card-statements';
import {
  BUCKETS,
  BUCKET_ORDER,
  amountsByBucket,
  totalDue,
  totalUnresolved,
  type Bucket,
} from './buckets';

const CALM_BUCKETS: Bucket[] = ['matches', 'accepted', 'bank', 'old'];

export function Summary({
  data,
  filter,
  onFilter,
  onShowByAmount,
}: {
  data: ReconciliationResponse;
  filter: Bucket | null;
  onFilter: (c: Bucket | null) => void;
  onShowByAmount: () => void;
}) {
  const { statements, result } = data;
  const total = statements.reduce(
    (s, e) => s + Math.round(e.minimumPayment),
    0
  );
  const visible = useCountUp(total);

  const lines = result.lines.filter(isPending);
  const count =
    lines.length + result.leftovers.filter(isPendingLeftover).length;
  const disputes = result.lines.filter((l) => l.decision === 'disputed');
  const unresolved = totalUnresolved(lines);

  const amounts = amountsByBucket(result.lines);
  const byAmount = result.lines.filter(
    (l) => l.verdict === 'matches' && l.amountOnly && !l.decision
  ).length;
  const linesTotal = Array.from(amounts.values()).reduce((a, b) => a + b, 0);
  const parts = BUCKET_ORDER.filter((c) => (amounts.get(c) ?? 0) > 0);
  // Pagada o no, la app lo sabe por la categoría: lo ya cubierto no es urgente.
  const byDueLabel = new Map<string, { names: string[]; total: number }>();
  for (const e of statements) {
    const p = dueLabel(e.dueDate);
    const paid = e.paymentCategoryId
      ? (data.budgets[e.paymentCategoryId]?.paid ?? 0)
      : 0;
    // Con una categoría para varias tarjetas, está pagada cuando alcanza a todas.
    const owed = dueByCategory(statements, e.paymentCategoryId).total;
    if (!p.urgent || paid >= owed - 10) continue;
    const before = byDueLabel.get(p.text) ?? { names: [], total: 0 };
    byDueLabel.set(p.text, {
      names: [...before.names, statementName(e)],
      total: before.total + e.minimumPayment,
    });
  }
  const urgentDues = Array.from(byDueLabel);
  const misread = statements.flatMap((e) => {
    const wrong = e.sumChecks.find((x) => !x.matches);
    return wrong
      ? [
          `${statementName(e)}: hay ${formatPesos(Math.abs(wrong.computed - wrong.printed))} de diferencia con lo que imprime el banco.`,
        ]
      : [];
  });
  const oldLines = result.lines.filter(
    (l) => l.verdict === 'no_history' && !l.decision
  );
  // Sin ningún cobro que cuadre no hay con qué decir que todo está bien.
  const anyMatch = result.lines.some((l) => l.verdict === 'matches');
  const withoutCard = statements.filter((e) => !e.creditCardId).length;

  return (
    <section aria-label="Resumen" className="space-y-4 sm:space-y-6">
      <div>
        <h2 className="max-w-4xl text-balance text-2xl font-semibold leading-tight sm:text-3xl">
          Te cobran <span className="tabular-nums">{formatPesos(visible)}</span>{' '}
          en{' '}
          {statements.length === 1
            ? '1 tarjeta'
            : `${statements.length} tarjetas`}
          .{' '}
          {count > 0 ? (
            <span className="text-orange-700 dark:text-primary lg:block">
              {count === 1 ? 'Falta 1 cosa' : `Faltan ${count} cosas`} por
              aclarar
              {unresolved > 0 && (
                <>
                  , por{' '}
                  <span className="tabular-nums">
                    {formatPesos(unresolved)}
                  </span>
                </>
              )}
              .
            </span>
          ) : disputes.length > 0 ? (
            <span className="text-red-700 dark:text-red-400 lg:block">
              Vas a reclamar {formatPesos(totalDue(disputes))}.
            </span>
          ) : withoutCard === 0 && !misread.length && anyMatch ? (
            <span className="text-emerald-700 dark:text-emerald-400">
              No queda nada por aclarar.
            </span>
          ) : null}
        </h2>
        {urgentDues.length > 0 && (
          <a
            href="#cards"
            className="mt-2 flex min-h-11 flex-wrap content-center items-center gap-x-4 rounded-md text-sm text-muted-foreground underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground"
          >
            {urgentDues.map(([text, { names, total: owed }]) => (
              <span key={text}>
                <span className="font-medium text-red-700 dark:text-red-400">
                  {text}:{' '}
                  <span className="tabular-nums">{formatPesos(owed)}</span>
                </span>{' '}
                ({names.join(' y ')})
              </span>
            ))}
          </a>
        )}
        {misread.map((t) => (
          <p
            key={t}
            role="alert"
            className="mt-2 font-medium text-red-700 dark:text-red-400"
          >
            No leí bien {t}
          </p>
        ))}
        {byAmount > 0 && (
          <button
            type="button"
            onClick={onShowByAmount}
            className="flex min-h-11 items-center rounded-md text-left text-sm text-muted-foreground underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground"
          >
            {byAmount === 1
              ? '1 cuadra por el valor, con otro nombre. Míralo.'
              : `${byAmount} cuadran por el valor, con otro nombre. Míralos.`}
          </button>
        )}
        {oldLines.length > 0 && (
          <p
            className={cn(
              'mt-2 text-sm text-muted-foreground',
              anyMatch && 'hidden sm:block'
            )}
          >
            {oldLines.length === 1
              ? 'No puedo revisar 1 cobro'
              : `No puedo revisar ${oldLines.length} cobros`}{' '}
            por {formatPesos(totalDue(oldLines))}: son de antes de tus gastos
            con tarjeta en la app.
          </p>
        )}
        {withoutCard > 0 && (
          <p className="mt-2 text-sm text-amber-700 dark:text-amber-400">
            {withoutCard === 1
              ? 'Un extracto no tiene tarjeta en la app. Elígela abajo para revisarlo.'
              : `${withoutCard} extractos no tienen tarjeta en la app. Elígelas abajo para revisarlos.`}
          </p>
        )}
      </div>

      {linesTotal > 0 && (
        <div>
          <div
            className="flex h-4 w-full gap-px overflow-hidden rounded-sm bg-foreground/5"
            aria-hidden
          >
            {parts.map((c) => (
              <div
                key={c}
                className={cn(
                  'h-full min-w-1 origin-left transition-[flex-grow,opacity] duration-300 ease-out animate-in slide-in-from-left-full motion-reduce:animate-none motion-reduce:transition-none',
                  BUCKETS[c].bar,
                  filter && filter !== c && 'opacity-25'
                )}
                style={{ flexGrow: amounts.get(c), flexBasis: 0 }}
              />
            ))}
          </div>
          <ul className="-mx-2 mt-3 grid grid-cols-2 gap-x-1 sm:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] sm:gap-y-1">
            {parts.map((c) => (
              <li
                key={c}
                // En el teléfono, primero lo que pide algo.
                className={cn(CALM_BUCKETS.includes(c) && 'hidden sm:block')}
              >
                <button
                  type="button"
                  aria-pressed={filter === c}
                  onClick={() => onFilter(filter === c ? null : c)}
                  className={cn(
                    'grid min-h-11 w-full grid-cols-[auto_1fr] items-center gap-x-2 rounded-md px-2 py-1 text-left text-sm transition-colors hover:bg-foreground/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    filter === c && 'bg-foreground/10'
                  )}
                >
                  <span
                    className={cn('h-2.5 w-2.5 rounded-[2px]', BUCKETS[c].bar)}
                    aria-hidden
                  />
                  <span className="text-muted-foreground">
                    {BUCKETS[c].name}
                  </span>
                  <span className="col-start-2 font-medium tabular-nums">
                    {formatPesos(amounts.get(c) ?? 0)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
