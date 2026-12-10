'use client';

import { useState } from 'react';
import { Check, Trash2, TriangleAlert } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { isPending } from '@/lib/card-statements/matching';
import {
  daysBetween,
  shortDate,
  formatPesos,
} from '@/lib/card-statements/format';
import {
  statementName,
  cardName,
  dueByCategory,
} from '@/lib/card-statements/links';
import { cn } from '@/lib/utils';
import {
  BANK_LABELS,
  type StoredStatement,
  type ReconciliationResponse,
} from '@/types/card-statements';
import type { Category } from '@/types/funds';
import { dueLabel } from './due-label';

interface Props {
  data: ReconciliationResponse;
  categories: Category[];
  filter: string | null;
  onFilter: (statementId: string | null) => void;
  onLink: (
    id: string,
    change: { creditCardId?: string | null; paymentCategoryId?: string | null }
  ) => void;
  onRemove: (id: string) => void;
}

export function StatementCards(p: Props) {
  const [removing, setRemoving] = useState<StoredStatement | null>(null);
  return (
    <section aria-label="Tarjetas">
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {p.data.statements.map((e) => (
          <StatementCard
            key={e.id}
            e={e}
            {...p}
            onAskRemove={() => setRemoving(e)}
          />
        ))}
      </ul>
      <AlertDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              ¿Quitar el extracto {removing ? statementName(removing) : ''}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Se borran sus movimientos y lo que marcaste en ellos. Tus gastos
              no cambian. Puedes subir el PDF otra vez.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11">Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="h-11"
              onClick={() => removing && p.onRemove(removing.id)}
            >
              Quitar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function StatementCard({
  e,
  data,
  categories,
  filter,
  onFilter,
  onLink,
  onAskRemove,
}: Props & { e: StoredStatement; onAskRemove: () => void }) {
  const p = dueLabel(e.dueDate);
  const [changing, setChanging] = useState(false);
  const needsCard = !e.creditCardId;
  const needsCategory = !e.paymentCategoryId;
  const category = categories.find((c) => c.id === e.paymentCategoryId);
  const appCard = data.cards.find((t) => t.id === e.creditCardId);
  const matches = e.sumChecks.every((c) => c.matches);
  const wrong = e.sumChecks.find((c) => !c.matches);
  const missingCount = data.result.lines.filter(
    (l) => l.statementId === e.id && isPending(l)
  ).length;
  const budget = e.paymentCategoryId
    ? data.budgets[e.paymentCategoryId]
    : undefined;
  const shared = dueByCategory(data.statements, e.paymentCategoryId);
  const diff = budget ? budget.expected - shared.total : 0;
  const forCards = shared.cards > 1 ? ` para las ${shared.cards} tarjetas` : '';
  const chosen = filter === e.id;

  return (
    <li
      className={cn(
        'flex flex-col rounded-lg border border-foreground/10 bg-card transition-colors',
        chosen && 'border-foreground/60'
      )}
    >
      <div className="flex items-start justify-between gap-2 p-4 pb-0">
        <div className="min-w-0">
          <h3 className="font-medium">
            {BANK_LABELS[e.bank]}{' '}
            <span className="tabular-nums text-muted-foreground">
              {e.lastFour}
            </span>
          </h3>
          <p className="truncate text-sm capitalize text-muted-foreground">
            {e.holder.toLowerCase()}
          </p>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="-mr-2 -mt-2 h-11 w-11 shrink-0 text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
          aria-label={`Quitar el extracto ${statementName(e)}`}
          onClick={onAskRemove}
        >
          <Trash2 aria-hidden />
        </Button>
      </div>

      <div className="px-4 pt-3">
        <p className="text-2xl font-semibold tabular-nums">
          {formatPesos(e.minimumPayment)}
        </p>
        <p className="mt-1 flex flex-wrap gap-x-3 text-sm">
          <span
            className={
              p.urgent
                ? 'font-medium text-red-700 dark:text-red-400'
                : 'text-muted-foreground'
            }
          >
            {p.text}
          </span>
          {e.status && (
            <span className="text-amber-700 dark:text-amber-400">
              {e.status}
            </span>
          )}
        </p>
      </div>

      <div className="mt-4 space-y-3 px-4 pb-3 text-sm">
        <p className="flex items-start gap-2">
          {matches ? (
            <Check
              className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
              aria-hidden
            />
          ) : (
            <TriangleAlert
              className="mt-0.5 h-4 w-4 shrink-0 text-red-600 dark:text-red-400"
              aria-hidden
            />
          )}
          <span
            className={
              matches
                ? 'text-muted-foreground'
                : 'text-red-700 dark:text-red-400'
            }
          >
            {matches
              ? 'Los movimientos suman lo que cobra el banco'
              : `No leí bien este extracto: en "${wrong?.name}" hay ${formatPesos(Math.abs((wrong?.computed ?? 0) - (wrong?.printed ?? 0)))} de diferencia`}
          </span>
        </p>

        {!(needsCard || needsCategory || changing) && (
          <p className="flex items-center justify-between gap-2">
            <span className="min-w-0 break-words text-muted-foreground">
              Es{' '}
              {appCard
                ? cardName(appCard.bank, appCard.lastFour)
                : 'tu tarjeta'}
              , se paga con {category?.name ?? 'otra categoría'}
            </span>
            <Button
              variant="ghost"
              className="-mr-2 h-11 shrink-0 px-2 hover:bg-foreground/5 hover:text-foreground"
              aria-label={`Cambiar la tarjeta o la categoría de ${statementName(e)}`}
              onClick={() => setChanging(true)}
            >
              Cambiar
            </Button>
          </p>
        )}
        {(needsCard || changing) && (
          <div className="space-y-1">
            <label
              className={
                e.creditCardId
                  ? 'text-muted-foreground'
                  : 'font-medium text-amber-700 dark:text-amber-400'
              }
              htmlFor={`tarjeta-${e.id}`}
            >
              {e.creditCardId ? 'Es tu tarjeta' : '¿Cuál de tus tarjetas es?'}
            </label>
            <Select
              value={e.creditCardId ?? ''}
              onValueChange={(v) => onLink(e.id, { creditCardId: v })}
            >
              <SelectTrigger id={`tarjeta-${e.id}`} className="h-11">
                <SelectValue placeholder="Elige una tarjeta" />
              </SelectTrigger>
              <SelectContent>
                {data.cards.map((t) => (
                  <SelectItem key={t.id} value={t.id}>
                    {cardName(t.bank, t.lastFour)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}

        <div className="space-y-1">
          {(needsCategory || changing) && (
            <>
              <label
                className="text-muted-foreground"
                htmlFor={`categoria-${e.id}`}
              >
                Se paga con la categoría
              </label>
              <Select
                value={e.paymentCategoryId ?? ''}
                onValueChange={(v) => onLink(e.id, { paymentCategoryId: v })}
              >
                <SelectTrigger id={`categoria-${e.id}`} className="h-11">
                  <SelectValue placeholder="Elige la categoría" />
                </SelectTrigger>
                <SelectContent>
                  {categories.map((c) => (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </>
          )}
          {budget && (
            <p className="tabular-nums">
              {budget.expected === 0 ? (
                <span className="text-amber-700 dark:text-amber-400">
                  No tiene presupuesto este período
                </span>
              ) : diff >= 0 ? (
                <span className="text-muted-foreground">
                  Presupuesto {formatPesos(budget.expected)}
                  {forCards}, alcanza
                </span>
              ) : (
                <span className="text-red-700 dark:text-red-400">
                  Presupuesto {formatPesos(budget.expected)}
                  {forCards}, faltan {formatPesos(-diff)}
                </span>
              )}
              {budget.paid > 0 && (
                <span className="text-muted-foreground">
                  {' '}
                  (ya pagaste {formatPesos(budget.paid)}
                  {shared.cards > 1 && ' entre todas'})
                </span>
              )}
            </p>
          )}
        </div>

        {e.foreignSections.length > 0 && (
          <p className="text-muted-foreground">
            El PDF también trae{' '}
            {e.foreignSections
              .map((s) =>
                s.amount
                  ? `${s.label.toLowerCase()} (cuota de ${formatPesos(s.amount)}${s.dueDate ? `, vence el ${shortDate(s.dueDate)}` : ''})`
                  : s.label.toLowerCase()
              )
              .join(' y ')}
            . Eso no se revisa aquí.
          </p>
        )}
      </div>

      <button
        type="button"
        aria-pressed={chosen}
        onClick={() => onFilter(chosen ? null : e.id)}
        className="mt-auto min-h-11 rounded-b-lg border-t border-foreground/10 px-4 text-left text-sm font-medium transition-colors hover:bg-foreground/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {chosen
          ? 'Ver todas las tarjetas'
          : missingCount > 0
            ? `Ver ${missingCount === 1 ? 'el cobro' : `los ${missingCount} cobros`} por aclarar`
            : 'Ver los movimientos'}
      </button>
    </li>
  );
}
