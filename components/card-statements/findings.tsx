'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import {
  daysBetween,
  shortDate,
  formatPesos,
} from '@/lib/card-statements/format';
import { statementName } from '@/lib/card-statements/links';
import { cn } from '@/lib/utils';
import type {
  StoredDecision,
  StoredStatement,
  LeftoverExpense,
  ReconciledLine,
  ReconciliationResponse,
} from '@/types/card-statements';
import {
  BUCKETS,
  groupLines,
  totalDue,
  totalUnresolved,
  type Bucket,
} from './buckets';
import { EXTRAS } from './extras';
import { RowActions, LineRow } from './line-row';
import { disputeLabel, isDoubleCharge } from './dispute';

export interface FindingActions {
  busy: Set<string>;
  move: (l: ReconciledLine) => void;
  correct: (l: ReconciledLine) => void;
  register: (ls: ReconciledLine[]) => void;
  decide: (statementId: string, key: string, d: StoredDecision | null) => void;
  /** El gasto propuesto sí (o no) es de ese cobro. */
  confirm: (ls: ReconciledLine[]) => void;
  reject: (l: ReconciledLine) => void;
  acceptMany: (ls: ReconciledLine[]) => void;
  remove: (s: LeftoverExpense) => void;
  dispute: (ls: ReconciledLine[], e: StoredStatement) => void;
}

interface Props {
  data: ReconciliationResponse;
  card: string | null;
  bucket: Bucket | null;
  actions: FindingActions;
}

const BUCKET_OF_GROUP = {
  suspicious: 'alert',
  overdueBalance: 'alert',
  late: 'alert',
  newFees: 'alert',
  disputes: 'dispute',
  wrongCard: 'card',
  toConfirm: 'missing',
  unregistered: 'missing',
  differentAmount: 'amount',
  matching: 'matches',
  byAmount: 'matches',
  accepted: 'accepted',
  bank: 'bank',
  oldLines: 'old',
} as const satisfies Record<string, Bucket>;

export function Findings({ data, card, bucket, actions: a }: Props) {
  const g = groupLines({
    lines: data.result.lines.filter((l) => !card || l.statementId === card),
    leftovers: data.result.leftovers.filter(
      (s) => !card || s.statementId === card
    ),
  });
  const shows = (group: keyof typeof BUCKET_OF_GROUP) =>
    (!bucket || bucket === BUCKET_OF_GROUP[group]) && g[group].length > 0;
  const statementOf = (id: string) => data.statements.find((e) => e.id === id)!;

  const list = useRef<HTMLDivElement>(null);
  const last = useRef({ t: 0, x: 0, y: 0 });
  const toFocus = useRef<{ id: string; next: string | null } | null>(null);

  // La fila de abajo sube bajo el dedo: un doble toque no arregla dos.
  const tap = (ev: React.MouseEvent<HTMLElement>, f: () => void) => {
    const before = last.current;
    const now = { t: ev.timeStamp, x: ev.clientX, y: ev.clientY };
    last.current = now;
    if (
      now.t - before.t < 500 &&
      Math.abs(now.x - before.x) < 12 &&
      Math.abs(now.y - before.y) < 12
    )
      return;
    const rows = Array.from(
      list.current?.querySelectorAll<HTMLElement>('[data-row]') ?? []
    );
    const i = rows.findIndex((x) => x.contains(ev.currentTarget));
    const other = rows[i + 1] ?? rows[i - 1];
    if (i >= 0)
      toFocus.current = {
        id: rows[i].dataset.row!,
        next: other?.dataset.row ?? null,
      };
    f();
  };

  // Con el teclado se sigue en la fila de al lado, no desde el principio.
  useEffect(() => {
    const e = toFocus.current;
    if (!e || a.busy.has(e.id)) return;
    toFocus.current = null;
    if (document.activeElement !== document.body || !e.next) return;
    list.current
      ?.querySelector<HTMLElement>(`[data-row="${CSS.escape(e.next)}"] button`)
      ?.focus({ preventScroll: true });
  }, [data, a.busy]);

  const renderButton = (
    id: string,
    text: string,
    f: () => void,
    primary = false,
    subject?: ReconciledLine
  ) => (
    <Button
      key={text}
      variant="outline"
      className={cn(
        'h-11 [@media(pointer:fine)]:h-9',
        primary
          ? 'border-primary/50 px-3 text-orange-700 hover:bg-primary hover:text-primary-foreground dark:text-orange-400 dark:hover:text-primary-foreground sm:px-4'
          : 'border-transparent px-2 text-muted-foreground hover:bg-foreground/5 hover:text-foreground sm:px-4'
      )}
      aria-label={
        subject &&
        `${text}: ${subject.line.description}, ${formatPesos(subject.line.amount)}`
      }
      onClick={(ev) => tap(ev, f)}
    >
      {text}
    </Button>
  );
  const renderPending = (id: string) =>
    a.busy.has(id) ? (
      <span
        role="status"
        className="flex min-h-11 items-center px-2 text-sm text-muted-foreground [@media(pointer:fine)]:min-h-9"
      >
        Guardando…
      </span>
    ) : null;
  const row = (l: ReconciledLine, actions?: React.ReactNode) => (
    <LineRow
      key={`${l.statementId}#${l.line.key}`}
      l={l}
      statement={statementOf(l.statementId)}
      cards={data.cards}
      actions={renderPending(`${l.statementId}#${l.line.key}`) ?? actions}
    />
  );
  const idOf = (l: ReconciledLine) => `${l.statementId}#${l.line.key}`;
  const correct = (l: ReconciledLine, text: string) =>
    renderButton(
      idOf(l),
      text,
      () => a.decide(l.statementId, l.line.key, 'correct'),
      false,
      l
    );
  const dispute = (l: ReconciledLine) =>
    renderButton(
      idOf(l),
      disputeLabel(l),
      () => a.decide(l.statementId, l.line.key, 'disputed'),
      false,
      l
    );
  const isNotThis = (l: ReconciledLine) =>
    renderButton(idOf(l), 'No es este gasto', () => a.reject(l), false, l);

  const isThis = (l: ReconciledLine) => {
    const c = l.candidate;
    const e = statementOf(l.statementId);
    const onOther =
      c &&
      !(
        c.method === 'credit' &&
        c.creditCardId !== null &&
        e.cardIds.includes(c.creditCardId)
      );
    return renderButton(
      idOf(l),
      onOther ? `Sí, mover a ${statementName(e)}` : 'Sí, es este',
      () => a.confirm([l]),
      !!c,
      l
    );
  };

  const unregisteredCount = g.payments.filter((l) =>
    l.alerts.some((x) => x.type === 'unregistered_payment')
  ).length;

  const notDeleted = g.refunds.filter((l) =>
    l.alerts.some((x) => x.type === 'refunded_expense')
  ).length;

  const nothingLeft =
    !bucket &&
    !g.suspicious.length &&
    !g.wrongCard.length &&
    !g.toConfirm.length &&
    !g.unregistered.length &&
    !g.differentAmount.length &&
    !g.overdueBalance.length &&
    !g.late.length &&
    !g.newFees.length &&
    !g.leftovers.length;

  return (
    <div ref={list} className="space-y-8 [container-type:inline-size]">
      {nothingLeft && (
        <p className="rounded-lg border border-emerald-600/30 bg-emerald-600/5 px-4 py-6 text-center font-medium text-emerald-700 dark:text-emerald-400">
          {card
            ? 'Esta tarjeta no tiene nada por aclarar.'
            : g.disputes.length
              ? `Revisaste todo. Reclámale al banco ${g.disputes.length === 1 ? 'el cobro' : `los ${g.disputes.length} cobros`} de abajo antes de pagar.`
              : 'Revisaste todo.'}
        </p>
      )}

      {shows('suspicious') && (
        <Group
          bucket="alert"
          title="¿Los reconoces?"
          hint="Cobros que no te cuadran con nada y traen algo raro."
          lines={g.suspicious}
        >
          {g.suspicious.map((l) =>
            row(l, [
              l.candidate ? isThis(l) : null,
              l.candidate
                ? isNotThis(l)
                : !l.expenses.length
                  ? renderButton(
                      idOf(l),
                      isDoubleCharge(l)
                        ? 'Fueron dos compras'
                        : 'Es mío, registrar',
                      () => a.register([l]),
                      false,
                      l
                    )
                  : correct(l, 'Está bien'),
              dispute(l),
            ])
          )}
        </Group>
      )}

      {shows('wrongCard') && (
        <Group
          bucket="card"
          title="Los pusiste en otra tarjeta"
          hint="El banco los cobra en una y tú los registraste en otra."
          lines={g.wrongCard}
        >
          {g.wrongCard.map((l) =>
            row(l, [
              renderButton(
                idOf(l),
                `Mover a ${statementName(statementOf(l.statementId))}`,
                () => (l.amountOnly ? a.confirm([l]) : a.move(l)),
                true,
                l
              ),
              l.amountOnly && isNotThis(l),
              correct(l, 'Dejar así'),
            ])
          )}
        </Group>
      )}

      {shows('toConfirm') && (
        <Group
          bucket="missing"
          title="¿Es este gasto?"
          hint="Tienes uno del mismo valor, con otro nombre o pagado de otra forma."
          lines={g.toConfirm}
          action={
            g.toConfirm.length > 1 ? (
              <Button
                className="h-11 [@media(pointer:fine)]:h-9"
                disabled={g.toConfirm.some((l) => a.busy.has(idOf(l)))}
                onClick={() => a.confirm(g.toConfirm)}
              >
                Sí a los {g.toConfirm.length}
              </Button>
            ) : null
          }
        >
          {g.toConfirm.map((l) =>
            row(l, [isThis(l), isNotThis(l), dispute(l)])
          )}
        </Group>
      )}

      {shows('unregistered') && (
        <Group
          bucket="missing"
          title="No los tienes registrados"
          hint="El banco los cobra y no encontré un gasto parecido."
          lines={g.unregistered}
          action={
            EXTRAS.registerMany && g.unregistered.length > 1 ? (
              <Button
                className="h-11 [@media(pointer:fine)]:h-9"
                onClick={() => a.register(g.unregistered)}
              >
                Registrar los {g.unregistered.length}
              </Button>
            ) : null
          }
        >
          {g.unregistered.map((l) =>
            row(l, [
              renderButton(
                idOf(l),
                'Registrar',
                () => a.register([l]),
                true,
                l
              ),
              dispute(l),
              correct(l, 'Ignorar'),
            ])
          )}
        </Group>
      )}

      {shows('differentAmount') && (
        <Group
          bucket="amount"
          title="Los registraste por otro valor"
          hint="Parecen el mismo gasto, con una cifra distinta."
          lines={g.differentAmount}
        >
          {g.differentAmount.map((l) =>
            row(l, [
              renderButton(
                idOf(l),
                `Corregir a ${formatPesos(l.line.amount)}`,
                () => a.correct(l),
                true,
                l
              ),
              correct(l, 'Dejar así'),
              dispute(l),
            ])
          )}
        </Group>
      )}

      {shows('overdueBalance') && (
        <Group
          bucket="alert"
          title="Quedó sin pagar del mes pasado"
          hint="El banco lo suma al pago de este mes."
          lines={g.overdueBalance}
        >
          {g.overdueBalance.map((l) =>
            row(l, [correct(l, 'Sí, lo debo'), dispute(l)])
          )}
        </Group>
      )}

      {shows('late') && (
        <Group
          bucket="alert"
          title="Intereses por pagar tarde"
          hint="Si pagaste a tiempo, esto se le reclama al banco."
          lines={g.late}
          action={
            g.late.length > 1 ? (
              <Button
                variant="outline"
                className="h-11 hover:bg-foreground/5 hover:text-foreground [@media(pointer:fine)]:h-9"
                disabled={g.late.some((l) => a.busy.has(idOf(l)))}
                onClick={() => a.acceptMany(g.late)}
              >
                Están bien los {g.late.length}
              </Button>
            ) : null
          }
        >
          {g.late.map((l) => row(l, [correct(l, 'Está bien'), dispute(l)]))}
        </Group>
      )}

      {shows('newFees') && (
        <Group
          bucket="alert"
          title="Cobros nuevos del banco"
          hint="No te los cobraba antes, o subieron más de 20 %."
          lines={g.newFees}
        >
          {g.newFees.map((l) => row(l, [correct(l, 'Está bien'), dispute(l)]))}
        </Group>
      )}

      {!bucket && g.leftovers.length > 0 && (
        <Group
          bucket="old"
          title="Los registraste y el banco no los cobra"
          hint="No suman a lo que debes pagar."
        >
          {g.leftovers.map((s) => {
            const e = statementOf(s.statementId);
            const near = daysBetween(s.expense.date, e.cutoff) <= 3;
            return (
              <li
                key={s.key}
                data-row={s.key}
                className="grid grid-cols-[3.25rem_minmax(0,1fr)_auto] items-baseline gap-x-3 px-3 py-3 sm:px-4 [@container(min-width:42rem)]:grid-cols-[3.25rem_minmax(0,1fr)_auto_7rem] [@container(min-width:42rem)]:items-center [@container(min-width:42rem)]:gap-x-4"
              >
                <span className="text-sm tabular-nums text-muted-foreground">
                  {shortDate(s.expense.date)}
                </span>
                <p className="min-w-0 break-words font-medium">
                  {s.expense.description}
                  <span className="block text-sm font-normal text-muted-foreground [@container(min-width:56rem)]:ml-2 [@container(min-width:56rem)]:inline">
                    {statementName(e)}
                  </span>
                </p>
                <span className="whitespace-nowrap text-right font-medium tabular-nums [@container(min-width:42rem)]:col-start-4 [@container(min-width:42rem)]:row-[1/span_2] [@container(min-width:42rem)]:self-center">
                  {formatPesos(s.expense.amount)}
                </span>
                <p className="col-span-3 mt-1 text-sm text-muted-foreground sm:col-[2/4] [@container(min-width:42rem)]:col-[2/3] [@container(min-width:42rem)]:row-start-2">
                  {s.type === 'duplicate'
                    ? `Tienes otro igual que sí cobran: "${s.twin?.description}", ${shortDate(s.twin?.date ?? '')}. Parece registrado dos veces.`
                    : near
                      ? 'Fue cerca del corte: puede llegar en el próximo extracto.'
                      : 'Puede estar en otra tarjeta, o nunca se cobró.'}
                </p>
                <RowActions>
                  {renderPending(s.key) ?? [
                    s.type === 'duplicate' &&
                      renderButton(
                        s.key,
                        'Borrar el repetido',
                        () => a.remove(s),
                        true
                      ),
                    renderButton(s.key, 'Dejar así', () =>
                      a.decide(s.statementId, s.key, 'correct')
                    ),
                  ]}
                </RowActions>
              </li>
            );
          })}
        </Group>
      )}

      {shows('disputes') && (
        <Group
          bucket="dispute"
          title="Para reclamarle al banco"
          hint="Los marcaste como cobros que no corresponden."
          lines={g.disputes}
          action={
            EXTRAS.dispute
              ? data.statements
                  .filter((e) => g.disputes.some((l) => l.statementId === e.id))
                  .map((e) => (
                    <Button
                      key={e.id}
                      variant="outline"
                      className="h-11 hover:bg-foreground/5 hover:text-foreground [@media(pointer:fine)]:h-9"
                      onClick={() => a.dispute(g.disputes, e)}
                    >
                      <Copy aria-hidden />
                      Copiar mensaje para {statementName(e)}
                    </Button>
                  ))
              : null
          }
        >
          {g.disputes.map((l) =>
            row(
              l,
              renderButton(idOf(l), 'Deshacer', () =>
                a.decide(l.statementId, l.line.key, null)
              )
            )
          )}
        </Group>
      )}

      <div className="divide-y divide-foreground/10 border-y border-foreground/10">
        {shows('matching') && (
          <Fold
            bucket="matches"
            title={`${g.matching.length} ${g.matching.length === 1 ? 'cobro cuadra' : 'cobros cuadran'}`}
            amount={totalDue(g.matching)}
            open={bucket === 'matches'}
          >
            {g.matching.map((l) => row(l))}
          </Fold>
        )}
        {shows('byAmount') && (
          <Fold
            bucket="matches"
            title={
              g.byAmount.length === 1
                ? '1 cuadra por el valor, con otro nombre'
                : `${g.byAmount.length} cuadran por el valor, con otro nombre`
            }
            amount={totalDue(g.byAmount)}
            open={bucket === 'matches' || g.byAmount.length <= 5}
            id="by-amount"
          >
            {g.byAmount.length > 1 && (
              <li className="flex justify-end px-3 py-2 sm:px-4">
                <Button
                  variant="outline"
                  className="h-11 hover:bg-foreground/5 hover:text-foreground [@media(pointer:fine)]:h-9"
                  disabled={g.byAmount.some((l) => a.busy.has(idOf(l)))}
                  onClick={() => a.confirm(g.byAmount)}
                >
                  Están bien los {g.byAmount.length}
                </Button>
              </li>
            )}
            {g.byAmount.map((l) => row(l, [isThis(l), isNotThis(l)]))}
          </Fold>
        )}
        {shows('accepted') && (
          <Fold
            bucket="accepted"
            title={`${g.accepted.length === 1 ? '1 cobro que aceptaste' : `${g.accepted.length} cobros que aceptaste`}`}
            amount={totalDue(g.accepted)}
            open={bucket === 'accepted'}
          >
            {g.accepted.map((l) =>
              row(
                l,
                renderButton(idOf(l), 'Deshacer', () =>
                  a.decide(l.statementId, l.line.key, null)
                )
              )
            )}
          </Fold>
        )}
        {shows('bank') && (
          <Fold
            bucket="bank"
            title="Intereses, seguros y cuota de manejo"
            amount={totalDue(g.bank)}
            open={bucket === 'bank'}
          >
            {g.bank.map((l) => row(l))}
          </Fold>
        )}
        {shows('oldLines') && (
          <Fold
            bucket="old"
            title={`${g.oldLines.length} compras de antes de usar la app`}
            amount={totalDue(g.oldLines)}
            open={bucket === 'old'}
          >
            {g.oldLines.map((l) => row(l, dispute(l)))}
          </Fold>
        )}
        {!bucket && g.payments.length > 0 && (
          <Fold
            bucket="matches"
            title={`Pagos que recibió el banco${unregisteredCount ? `, ${unregisteredCount} sin registrar` : ''}`}
            amount={null}
            open={false}
          >
            {g.payments.map((l) => row(l))}
          </Fold>
        )}
        {!bucket && g.refunds.length > 0 && (
          <Fold
            bucket="matches"
            title={`Devoluciones${notDeleted ? `, ${notDeleted} con el gasto todavía registrado` : ''}`}
            amount={null}
            open={notDeleted > 0}
          >
            {g.refunds.map((l) => row(l))}
          </Fold>
        )}
      </div>
    </div>
  );
}

function Group({
  bucket,
  title,
  hint,
  lines,
  action,
  children,
}: {
  bucket: Bucket;
  title: string;
  hint: string;
  lines?: ReconciledLine[];
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section>
      <div className="mb-2 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div>
          <h2 className="flex flex-wrap items-center gap-x-2 text-lg font-semibold">
            <span
              className={cn('h-2.5 w-2.5 rounded-[2px]', BUCKETS[bucket].bar)}
              aria-hidden
            />
            {title}
            {lines && (
              <span className="whitespace-nowrap font-normal tabular-nums text-muted-foreground">
                {bucket === 'amount'
                  ? `${formatPesos(totalUnresolved(lines))} de diferencia`
                  : formatPesos(totalDue(lines))}
              </span>
            )}
          </h2>
          <p className="text-sm text-muted-foreground">{hint}</p>
        </div>
        {action && <div className="flex flex-wrap gap-2">{action}</div>}
      </div>
      <ul className="divide-y divide-foreground/10 rounded-lg border border-foreground/10">
        {children}
      </ul>
    </section>
  );
}

function Fold({
  bucket,
  title,
  amount,
  open,
  id,
  children,
}: {
  bucket: Bucket;
  title: string;
  amount: number | null;
  open: boolean;
  id?: string;
  children: React.ReactNode;
}) {
  const [manual, setManual] = useState<boolean | null>(null);
  const shows = manual ?? open;
  return (
    <Collapsible
      id={id}
      className="scroll-mt-4"
      open={shows}
      onOpenChange={setManual}
    >
      <CollapsibleTrigger className="flex min-h-14 w-full items-center gap-2 px-4 text-left transition-colors hover:bg-foreground/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <ChevronRight
          className={cn(
            'h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none',
            shows && 'rotate-90'
          )}
          aria-hidden
        />
        <span
          className={cn(
            'h-2.5 w-2.5 shrink-0 rounded-[2px]',
            BUCKETS[bucket].bar
          )}
          aria-hidden
        />
        <span className="font-medium">{title}</span>
        {amount !== null && (
          <span className="ml-auto whitespace-nowrap tabular-nums text-muted-foreground">
            {formatPesos(amount)}
          </span>
        )}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="divide-y divide-foreground/10 border-t border-foreground/10">
          {children}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}
