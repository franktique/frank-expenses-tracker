'use client';

import { useMemo, useState } from 'react';
import { LineRow } from '@/components/card-statements/line-row';
import type { CardStatements } from '@/components/card-statements/use-card-statements';
import { useFindingActions } from '@/components/card-statements/use-finding-actions';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { useBudget } from '@/context/budget-context';
import {
  auditStateOf,
  auditSummary,
  fixKeyOf,
} from '@/lib/card-statements/audit';
import { formatPesos, shortDate } from '@/lib/card-statements/format';
import { isPendingLeftover } from '@/lib/card-statements/matching';
import { scopeToStatement } from '@/lib/card-statements/scope';
import type {
  AuditState,
  ReconciledLine,
  StoredStatement,
} from '@/types/card-statements';
import { AuditSummary } from './audit-summary';

interface AuditTabProps {
  statement: StoredStatement;
  /** Datos del mes de pago del extracto, sin recortar. */
  c: CardStatements;
}

const STATE_TEXT: Partial<Record<AuditState, string>> = {
  resolved: 'Resuelto',
  ignored: 'Ignorado',
  to_claim: 'Para reclamar al banco',
};

/** Solo una compra o un avance sin gasto se puede registrar. */
const canRegister = (l: ReconciledLine) =>
  l.verdict === 'unregistered' &&
  (l.line.type === 'purchase' || l.line.type === 'cash_advance');

/** Las inconsistencias de un extracto, con su corrección a un toque. */
export function AuditTab({ statement, c }: AuditTabProps) {
  const { categories, periods } = useBudget();
  const { actions, dialogs } = useFindingActions(
    c,
    { categories, periods },
    { recordFixes: true, confirmChanges: true }
  );
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const data = c.data;
  const scoped = useMemo(
    () => (data ? scopeToStatement(data, statement.id) : null),
    [data, statement.id]
  );
  if (!data || !scoped) return null;

  const summary = auditSummary(scoped.result, data.fixes);
  const rows = scoped.result.lines
    .map((l) => ({ l, state: auditStateOf(l, data.fixes) }))
    .filter(({ state }) => state !== 'ok');
  const leftovers = scoped.result.leftovers.filter(isPendingLeftover);
  const toRegister = rows.filter(
    ({ l, state }) =>
      state === 'pending' && canRegister(l) && picked.has(l.line.key)
  );

  const toggle = (key: string) =>
    setPicked((xs) => {
      const next = new Set(xs);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  const buttons = (l: ReconciledLine) => {
    const id = fixKeyOf(l);
    if (actions.busy.has(id)) {
      return (
        <span role="status" className="text-sm">
          Guardando…
        </span>
      );
    }
    const button = (text: string, onClick: () => void, primary = false) => (
      <Button
        key={text}
        variant="outline"
        className={
          primary
            ? 'h-11 border-primary/50 px-3'
            : 'h-11 border-transparent px-3 text-muted-foreground'
        }
        onClick={onClick}
      >
        {text}
      </Button>
    );
    return (
      <>
        {l.verdict === 'wrong_card' &&
          button('Mover a esta tarjeta', () => actions.move(l), true)}
        {l.verdict === 'wrong_payment_method' &&
          button(
            'Cambiar a crédito con esta tarjeta',
            () => actions.move(l),
            true
          )}
        {l.verdict === 'different_amount' &&
          button('Corregir valor', () => actions.correct(l), true)}
        {canRegister(l) &&
          button('Registrar gasto', () => actions.register([l]), true)}
        {button('Reclamar al banco', () =>
          actions.decide(l.statementId, l.line.key, 'disputed')
        )}
        {button('Ignorar', () =>
          actions.decide(l.statementId, l.line.key, 'correct')
        )}
      </>
    );
  };

  return (
    <div className="space-y-6">
      <AuditSummary summary={summary} />

      {rows.length === 0 && leftovers.length === 0 && (
        <p className="py-6 text-center text-sm text-muted-foreground">
          Este extracto no tiene inconsistencias.
        </p>
      )}

      {rows.length > 0 && (
        <section aria-label="Cobros por revisar">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h3 className="text-lg font-semibold">Cobros por revisar</h3>
            {toRegister.length > 1 && (
              <Button
                className="h-11"
                onClick={() => actions.register(toRegister.map((r) => r.l))}
              >
                Registrar los {toRegister.length}
              </Button>
            )}
          </div>
          <ul className="divide-y divide-foreground/10 rounded-lg border border-foreground/10 [container-type:inline-size]">
            {rows.map(({ l, state }) => (
              <LineRow
                key={l.line.key}
                l={l}
                statement={statement}
                cards={data.cards}
                actions={
                  state === 'pending' ? (
                    <>
                      {canRegister(l) && (
                        <label className="flex h-11 items-center gap-2 px-2 text-sm text-muted-foreground">
                          <Checkbox
                            className="h-5 w-5"
                            aria-label={`Elegir ${l.line.description}`}
                            checked={picked.has(l.line.key)}
                            onCheckedChange={() => toggle(l.line.key)}
                          />
                        </label>
                      )}
                      {buttons(l)}
                    </>
                  ) : (
                    <span className="text-sm text-muted-foreground">
                      {STATE_TEXT[state]}
                    </span>
                  )
                }
              />
            ))}
          </ul>
        </section>
      )}

      {leftovers.length > 0 && (
        <section aria-label="Registrados pero no en el extracto">
          <h3 className="mb-2 text-lg font-semibold">
            Registrados pero no en el extracto
          </h3>
          <ul className="divide-y divide-foreground/10 rounded-lg border border-foreground/10">
            {leftovers.map((s) => (
              <li
                key={s.key}
                className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-3 sm:px-4"
              >
                <span className="text-sm tabular-nums text-muted-foreground">
                  {shortDate(s.expense.date)}
                </span>
                <p className="min-w-0 flex-1 break-words font-medium">
                  {s.expense.description}
                </p>
                <span className="font-medium tabular-nums">
                  {formatPesos(s.expense.amount)}
                </span>
                <div className="flex w-full flex-wrap gap-2 sm:w-auto">
                  {actions.busy.has(s.key) ? (
                    <span role="status" className="text-sm">
                      Guardando…
                    </span>
                  ) : (
                    <>
                      {s.type === 'duplicate' && (
                        <Button
                          variant="outline"
                          className="h-11 border-primary/50 px-3"
                          onClick={() => actions.remove(s)}
                        >
                          Borrar el repetido
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        className="h-11 border-transparent px-3 text-muted-foreground"
                        onClick={() =>
                          actions.decide(s.statementId, s.key, 'correct')
                        }
                      >
                        Dejar así
                      </Button>
                    </>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {dialogs}
    </div>
  );
}
