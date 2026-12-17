import { useRef, useState, type ReactNode } from 'react';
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
import { ToastAction, type ToastActionElement } from '@/components/ui/toast';
import { useToast } from '@/hooks/use-toast';
import type { useBudget } from '@/context/budget-context';
import {
  fixAmount,
  fixCard,
  fixPaymentMethod,
  type ExpenseChange,
} from '@/lib/card-statements/fixes';
import { pairKey } from '@/lib/card-statements/matching';
import { shortDate, formatPesos } from '@/lib/card-statements/format';
import { statementName } from '@/lib/card-statements/links';
import type {
  FixType,
  LeftoverExpense,
  ReconciledLine,
} from '@/types/card-statements';
import { disputeMessage } from './dispute';
import type { FindingActions } from './findings';
import { RegisterExpenses } from './register-expenses';
import type { AppliedFix, CardStatements } from './use-card-statements';

type Budget = ReturnType<typeof useBudget>;

/**
 * Las acciones de los hallazgos (mover, corregir, registrar, ignorar,
 * reclamar) con su cola, el Deshacer y los diálogos de registrar y borrar.
 * Las comparten Conciliación y el panel de extractos de cada tarjeta.
 */
export function useFindingActions(
  c: CardStatements,
  { categories, periods }: Pick<Budget, 'categories' | 'periods'>,
  {
    recordFixes = false,
    confirmChanges = false,
  }: {
    /** Anota cada arreglo en el extracto y lo desanota al deshacer. */
    recordFixes?: boolean;
    /** Pide un sí explícito antes de mover, corregir, ignorar o reclamar. */
    confirmChanges?: boolean;
  } = {}
): {
  actions: FindingActions;
  attempt: (id: string | string[], f: () => Promise<unknown>) => void;
  undo: (f: () => Promise<unknown>) => ToastActionElement;
  busy: Set<string>;
  showError: (e: unknown) => void;
  dialogs: ReactNode;
} {
  const { toast } = useToast();
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const stack = useRef<{ t: number; f: () => Promise<unknown> }[]>([]);
  const queue = useRef<Promise<void>>(Promise.resolve());
  const [registering, setRegistering] = useState<ReconciledLine[] | null>(null);
  const [deleting, setDeleting] = useState<LeftoverExpense | null>(null);
  const [asking, setAsking] = useState<{
    title: string;
    description: string;
    run: () => void;
  } | null>(null);

  /** Con confirmación activa, el cambio espera el sí del dueño. */
  const ask = (title: string, description: string, run: () => void) =>
    confirmChanges ? setAsking({ title, description, run }) : run();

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
    title: string,
    fixType: FixType
  ) => {
    const [g] = l.expenses;
    if (!g) return;
    const run = () =>
      attempt(`${l.statementId}#${l.line.key}`, async () => {
        // La fecha va explícita para que el servidor no la reinterprete.
        const payload = { ...next, date: g.date };
        const back = { ...before, date: g.date };
        if (recordFixes) {
          const fix: AppliedFix = {
            statementId: l.statementId,
            key: l.line.key,
            fixType,
            expenseId: g.id,
            before: back,
          };
          await c.applyFix(fix, payload);
          toast({
            title: title,
            description: `"${g.description}"`,
            action: undo(() => c.undoFix(fix)),
          });
          return;
        }
        await c.updateExpense(g.id, payload);
        toast({
          title: title,
          description: `"${g.description}"`,
          action: undo(() => c.updateExpense(g.id, back)),
        });
      });
    ask(title, `Se cambia "${g.description}".`, run);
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
        `Movido a ${statementName(e)}`,
        l.verdict === 'wrong_payment_method' ? 'to_credit' : 'move_card'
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
        `Corregido a ${formatPesos(fix.amount!)}`,
        'amount'
      );
    },
    register: setRegistering,
    decide: (statementId, key, d) => {
      const run = () =>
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
        );
      if (!d) return run();
      ask(
        d === 'disputed' ? 'Guardar para reclamar' : 'Dejar así',
        d === 'disputed'
          ? 'Este cobro queda guardado para reclamarlo al banco.'
          : 'Este cobro queda como correcto y sale de la lista.',
        run
      );
    },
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

  const dialogs = (
    <>
      {registering && c.data && (
        <RegisterExpenses
          lines={registering}
          data={c.data}
          categories={categories}
          periods={periods}
          onClose={() => setRegistering(null)}
          onRegister={async (requests) => {
            const done = await c.createExpenses(requests);
            const { ids, ready, created } = done;
            const fixes: AppliedFix[] = recordFixes
              ? created.map(({ line, id }) => {
                  const at = line.indexOf('#');
                  return {
                    statementId: line.slice(0, at),
                    key: line.slice(at + 1),
                    fixType: 'register',
                    expenseId: id,
                    before: null,
                  };
                })
              : [];
            try {
              for (const f of fixes) await c.applyFix(f, null);
            } catch (e) {
              showError(e);
            }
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
                  ? undo(async () => {
                      for (const f of fixes) await c.undoFix(f);
                      await c.deleteExpenses(ids);
                    })
                  : undefined,
              });
            }
            return done;
          }}
        />
      )}

      <AlertDialog
        open={asking !== null}
        onOpenChange={(open) => !open && setAsking(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{asking?.title}</AlertDialogTitle>
            <AlertDialogDescription>
              {asking?.description} Podrás deshacerlo.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11">Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="h-11"
              onClick={() => {
                const a = asking;
                setAsking(null);
                a?.run();
              }}
            >
              Confirmar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Borrar el gasto repetido?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleting &&
                `"${deleting.expense.description}" del ${shortDate(deleting.expense.date, true)} por ${formatPesos(deleting.expense.amount)}. Queda "${deleting.twin?.description}" del ${shortDate(deleting.twin?.date ?? deleting.expense.date, true)}. Podrás deshacerlo.`}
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
                  const restore = await c.removeExpense(s.expense.id);
                  toast({ title: 'Gasto borrado', action: undo(restore) });
                });
              }}
            >
              Borrar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );

  return { actions, attempt, undo, busy, showError, dialogs };
}
