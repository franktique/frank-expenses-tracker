'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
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
import { ToastAction } from '@/components/ui/toast';
import { useToast } from '@/hooks/use-toast';
import { useBudget } from '@/context/budget-context';
import {
  fixAmount,
  fixCard,
  fixPaymentMethod,
  type ExpenseChange,
} from '@/lib/card-statements/fixes';
import { pairKey } from '@/lib/card-statements/matching';
import { shortDate, formatPesos } from '@/lib/card-statements/format';
import { statementName } from '@/lib/card-statements/links';
import type { LeftoverExpense, ReconciledLine } from '@/types/card-statements';
import { BUCKETS, bucketOf, type Bucket } from './buckets';
import { EXTRAS } from './extras';
import { Findings, type FindingActions } from './findings';
import { UpcomingInstallments } from './upcoming-installments';
import { disputeMessage } from './dispute';
import { RegisterExpenses } from './register-expenses';
import { Summary } from './summary';
import {
  UploadList,
  useUploads,
  StatementPicker,
  DropZone,
} from './upload-statements';
import { StatementCards } from './statement-cards';
import { useCardStatements } from './use-card-statements';

export function CardStatementsView() {
  const { activePeriod, periods, categories, openPeriod } = useBudget();
  const { toast } = useToast();
  const c = useCardStatements(activePeriod?.id ?? null);
  const uploads = useUploads(() => void c.reload());

  const [bucket, setBucket] = useState<Bucket | null>(null);
  const [card, setCard] = useState<string | null>(null);
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const stack = useRef<{ t: number; f: () => Promise<unknown> }[]>([]);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const [registering, setRegistering] = useState<ReconciledLine[] | null>(null);
  const [deleting, setDeleting] = useState<LeftoverExpense | null>(null);

  const showError = (e: unknown) =>
    toast({
      title: 'No se guardó',
      description: (e as Error).message,
      variant: 'destructive',
    });
  /** Los arreglos se guardan en fila: tocar varios seguidos no pierde ninguno. */
  const attempt = (id: string | string[], f: () => Promise<unknown>) => {
    const ids = Array.isArray(id) ? id : [id];
    setBusy((xs) => new Set([...Array.from(xs), ...ids]));
    queue.current = queue.current
      .then(f)
      .catch(showError)
      .then(() =>
        setBusy((xs) => new Set(Array.from(xs).filter((x) => !ids.includes(x))))
      );
  };
  /** Varios arreglos seguidos comparten un solo Deshacer. */
  const undo = (f: () => Promise<unknown>) => {
    const t = Date.now();
    stack.current = [
      ...stack.current.filter((x) => t - x.t < 10_000),
      { t, f },
    ];
    const all = stack.current;
    return (
      <ToastAction
        altText="Deshacer"
        className="h-11"
        onClick={() => {
          stack.current = [];
          attempt('undo', async () => {
            for (const x of [...all].reverse()) await x.f();
          });
        }}
      >
        {all.length > 1 ? `Deshacer los ${all.length}` : 'Deshacer'}
      </ToastAction>
    );
  };

  const change = (
    l: ReconciledLine,
    next: ExpenseChange,
    before: ExpenseChange,
    title: string
  ) => {
    const [g] = l.expenses;
    if (!g) return;
    attempt(`${l.statementId}#${l.line.key}`, async () => {
      // La fecha va explícita para que el servidor no la reinterprete.
      await c.updateExpense(g.id, { ...next, date: g.date });
      toast({
        title: title,
        description: `"${g.description}"`,
        action: undo(() => c.updateExpense(g.id, { ...before, date: g.date })),
      });
    });
  };

  const actions: FindingActions = {
    busy,
    move: (l) => {
      const e = c.data?.statements.find((x) => x.id === l.statementId);
      const [g] = l.expenses;
      if (!e || !g) return;
      change(
        l,
        l.verdict === 'wrong_payment_method'
          ? fixPaymentMethod(l, e)
          : fixCard(l, e),
        {
          credit_card_id: g.creditCardId,
          payment_method: g.method as ExpenseChange['payment_method'],
        },
        `Movido a ${statementName(e)}`
      );
    },
    correct: (l) => {
      const [g] = l.expenses;
      if (!g) return;
      const fix = fixAmount(l);
      change(
        l,
        fix,
        { amount: g.amount },
        `Corregido a ${formatPesos(fix.amount!)}`
      );
    },
    register: setRegistering,
    decide: (statementId, key, d) =>
      attempt(
        key.startsWith('expense|') ? key : `${statementId}#${key}`,
        async () => {
          await c.decide(statementId, key, d);
          if (d) {
            toast({
              title:
                d === 'disputed'
                  ? 'Guardado para reclamar'
                  : 'Marcado como correcto',
              action: undo(() => c.decide(statementId, key, null)),
            });
          }
        }
      ),
    confirm: (ls) =>
      attempt(
        ls.map((l) => `${l.statementId}#${l.line.key}`),
        async () => {
          const pairs = ls.flatMap((l) => {
            const g = l.candidate ?? l.expenses[0];
            const e = c.data?.statements.find((x) => x.id === l.statementId);
            return g && e ? [{ l, g, e }] : [];
          });
          const mark = (decision: 'is_match' | null) =>
            c.decideMany(
              pairs.map(({ l, g }) => ({
                statementId: l.statementId,
                key: pairKey(l.line.key, g.id),
                decision,
              }))
            );
          await mark('is_match');
          // El que está en otra parte pasa además a la tarjeta que lo cobra.
          const moved = pairs.filter(
            ({ g, e }) =>
              !(
                g.method === 'credit' &&
                g.creditCardId !== null &&
                e.cardIds.includes(g.creditCardId)
              )
          );
          for (const { l, g, e } of moved) {
            const fix = fixCard(
              { ...l, verdict: 'wrong_card', expenses: [g] },
              e
            );
            await c.updateExpense(g.id, { ...fix, date: g.date });
          }
          toast({
            title:
              pairs.length > 1
                ? `${pairs.length} confirmados`
                : moved.length
                  ? `Movido a ${statementName(pairs[0].e)}`
                  : 'Confirmado',
            action: undo(async () => {
              for (const { g } of moved)
                await c.updateExpense(g.id, {
                  credit_card_id: g.creditCardId,
                  payment_method: g.method as ExpenseChange['payment_method'],
                  date: g.date,
                });
              await mark(null);
            }),
          });
        }
      ),
    reject: (l) => {
      const g = l.candidate ?? l.expenses[0];
      if (!g) return;
      const key = pairKey(l.line.key, g.id);
      attempt(`${l.statementId}#${l.line.key}`, async () => {
        await c.decide(l.statementId, key, 'not_match');
        toast({
          title: 'Anotado: no es ese gasto',
          action: undo(() => c.decide(l.statementId, key, null)),
        });
      });
    },
    acceptMany: (ls) =>
      attempt(
        ls.map((l) => `${l.statementId}#${l.line.key}`),
        async () => {
          const put = (decision: 'correct' | null) =>
            c.decideMany(
              ls.map((l) => ({
                statementId: l.statementId,
                key: l.line.key,
                decision,
              }))
            );
          await put('correct');
          toast({
            title: `${ls.length} marcados como correctos`,
            action: undo(() => put(null)),
          });
        }
      ),
    remove: setDeleting,
    dispute: (ls, e) => {
      navigator.clipboard
        .writeText(disputeMessage(ls, e))
        .then(() =>
          toast({
            title: 'Mensaje copiado',
            description: `Pégalo en el chat de ${statementName(e)}.`,
          })
        )
        .catch(() =>
          showError(new Error('El navegador no dejó copiar el mensaje'))
        );
    },
  };

  const goToMonth = (month: number, year: number) => {
    const p = periods.find(
      (x) => Number(x.month) === month && Number(x.year) === year
    );
    return p ? (
      <Button
        key={`${year}-${month}`}
        variant="outline"
        className="h-11 hover:bg-foreground/5 hover:text-foreground"
        onClick={() => void openPeriod(p.id).catch(showError)}
      >
        Se paga en {p.name}. Ver
      </Button>
    ) : (
      <span
        key={`${year}-${month}`}
        className="text-sm text-amber-700 dark:text-amber-400"
      >
        Se paga en{' '}
        {shortDate(
          `${year}-${String(month + 1).padStart(2, '0')}-01`,
          true
        ).slice(2)}
        . Crea ese período para verlo.
      </span>
    );
  };

  const hasStatements = (c.data?.statements.length ?? 0) > 0;
  const activeCard = c.data?.statements.some((e) => e.id === card)
    ? card
    : null;
  const only = activeCard
    ? statementName(c.data!.statements.find((e) => e.id === activeCard)!)
    : bucket
      ? BUCKETS[bucket].name
      : null;
  // Al aclarar lo último de una parte, se vuelve a ver todo.
  useEffect(() => {
    if (
      bucket &&
      c.data &&
      !c.data.result.lines.some((l) => bucketOf(l) === bucket)
    )
      setBucket(null);
  }, [c.data, bucket]);

  return (
    <DropZone
      uploads={uploads}
      className="mx-auto min-h-[80vh] w-[min(72rem,calc(100vw-3rem))] max-w-full space-y-8 pb-24"
    >
      <header className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">Conciliar extractos</h1>
          <p className="text-sm text-muted-foreground">
            {activePeriod
              ? `Pagos de ${activePeriod.name}`
              : 'Abre un período para empezar'}
          </p>
        </div>
        {(hasStatements || uploads.uploads.length > 0) && (
          <StatementPicker uploads={uploads} compact />
        )}
      </header>

      {c.status === 'loading' && (
        <p
          className="flex items-center gap-2 py-16 text-muted-foreground"
          role="status"
        >
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          Cargando tus extractos…
        </p>
      )}

      {c.status === 'error' && (
        <div
          className="rounded-lg border border-foreground/10 px-6 py-12 text-center"
          role="alert"
        >
          <p className="font-medium">No se pudo cargar la conciliación.</p>
          <Button className="mt-4 h-11" onClick={() => void c.reload()}>
            Intentar otra vez
          </Button>
        </div>
      )}

      {c.status === 'missing_tables' && (
        <div className="rounded-lg border border-foreground/10 px-6 py-12 text-center">
          <p className="text-lg font-semibold">
            Es la primera vez que usas esto
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
            Hay que crear dos tablas en tu base de datos. No cambia nada de lo
            que ya tienes.
          </p>
          <Button
            className="mt-4 h-11"
            disabled={busy.has('setUp')}
            onClick={() => attempt('setUp', c.setUp)}
          >
            Crear las tablas
          </Button>
        </div>
      )}

      {c.status === 'ready' &&
        !hasStatements &&
        activePeriod &&
        !uploads.uploads.length && (
          <>
            <StatementPicker uploads={uploads} compact={false} />
            {c.data!.otherMonths.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span>Ya tienes extractos de otros meses:</span>
                {c.data!.otherMonths.map((m) => goToMonth(m.month, m.year))}
              </div>
            )}
          </>
        )}

      <UploadList
        uploads={uploads}
        currentMonth={c.data?.period ?? null}
        onMonthChange={goToMonth}
      />

      {c.status === 'ready' && hasStatements && c.data && (
        <>
          <Summary
            data={c.data}
            filter={bucket}
            onFilter={(x) => {
              setCard(null);
              setBucket(x);
              if (x && window.innerWidth < 640)
                requestAnimationFrame(() =>
                  document.getElementById('only')?.scrollIntoView()
                );
            }}
            onShowByAmount={() => {
              setCard(null);
              setBucket(null);
              requestAnimationFrame(() => {
                const x = document.getElementById('by-amount');
                x?.querySelector<HTMLElement>(
                  'button[aria-expanded="false"]'
                )?.click();
                x?.scrollIntoView();
              });
            }}
          />
          {only && (
            <div
              id="only"
              className="flex min-h-11 scroll-mt-4 items-center justify-between gap-4 rounded-lg bg-foreground/5 py-1 pl-4 pr-1"
            >
              <p className="font-medium">Viendo solo: {only}</p>
              <Button
                variant="ghost"
                className="h-11 hover:bg-foreground/5 hover:text-foreground"
                onClick={() => {
                  setCard(null);
                  setBucket(null);
                }}
              >
                Ver todo
              </Button>
            </div>
          )}
          <Findings
            data={c.data}
            card={activeCard}
            bucket={bucket}
            actions={actions}
          />
          <div className="space-y-3">
            <h2 id="cards" className="scroll-mt-4 text-lg font-semibold">
              Qué pagar en cada tarjeta
            </h2>
            <StatementCards
              data={c.data}
              categories={categories}
              filter={activeCard}
              onFilter={(id) => {
                setCard(id);
                setBucket(null);
                requestAnimationFrame(() =>
                  document
                    .getElementById('only')
                    ?.scrollIntoView({ block: 'start' })
                );
              }}
              onLink={(id, change) =>
                attempt(id, async () => {
                  const e = c.data?.statements.find((x) => x.id === id);
                  await c.link(id, change);
                  if (!e) return;
                  const before =
                    'creditCardId' in change
                      ? { creditCardId: e.creditCardId }
                      : { paymentCategoryId: e.paymentCategoryId };
                  toast({
                    title: 'Cambio guardado',
                    description: 'Volví a revisar todos los cobros.',
                    action: undo(() => c.link(id, before)),
                  });
                })
              }
              onRemove={(id) => attempt(id, () => c.remove(id))}
            />
            {EXTRAS.upcomingInstallments && (
              <UpcomingInstallments lines={c.data.result.lines} />
            )}
          </div>
        </>
      )}

      {registering && c.data && (
        <RegisterExpenses
          lines={registering}
          data={c.data}
          categories={categories}
          periods={periods}
          onClose={() => setRegistering(null)}
          onRegister={async (requests) => {
            const done = await c.createExpenses(requests);
            const { ids, ready } = done;
            const alreadyThere = ready.length - ids.length;
            if (ready.length) {
              toast({
                title:
                  ids.length === 0
                    ? 'Ya estaban registrados'
                    : ids.length === 1
                      ? 'Gasto registrado'
                      : `${ids.length} gastos registrados`,
                description:
                  ids.length && alreadyThere
                    ? `${alreadyThere} ya estaban, no los repetí.`
                    : undefined,
                action: ids.length
                  ? undo(() => c.deleteExpenses(ids))
                  : undefined,
              });
            }
            return done;
          }}
        />
      )}

      <AlertDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Borrar el gasto repetido?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting &&
                `"${deleting.expense.description}" del ${shortDate(deleting.expense.date, true)} por ${formatPesos(deleting.expense.amount)}. Queda "${deleting.twin?.description}" del ${shortDate(deleting.twin?.date ?? deleting.expense.date, true)}. Esto no se puede deshacer.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11">Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="h-11"
              onClick={() => {
                const s = deleting;
                if (!s) return;
                attempt(s.key, async () => {
                  await c.deleteExpenses([s.expense.id]);
                  toast({ title: 'Gasto borrado' });
                });
              }}
            >
              Borrar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DropZone>
  );
}
