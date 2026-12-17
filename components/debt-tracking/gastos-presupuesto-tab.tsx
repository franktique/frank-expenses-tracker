'use client';

import { useMemo } from 'react';
import { LineRow, RowActions } from '@/components/card-statements/line-row';
import { PaymentCategorySelect } from '@/components/card-statements/payment-category-select';
import type { CardStatements } from '@/components/card-statements/use-card-statements';
import { useFindingActions } from '@/components/card-statements/use-finding-actions';
import { Button } from '@/components/ui/button';
import { useBudget } from '@/context/budget-context';
import { compareWithBudget } from '@/lib/card-statements/budget-comparison';
import { formatPesos, shortDate } from '@/lib/card-statements/format';
import { isPendingLeftover } from '@/lib/card-statements/matching';
import { scopeToStatement } from '@/lib/card-statements/scope';
import type { StoredStatement } from '@/types/card-statements';
import { BudgetComparison } from './budget-comparison';

interface GastosPresupuestoTabProps {
  statement: StoredStatement;
  /** Datos del mes de pago del extracto, sin recortar. */
  c: CardStatements;
}

/** Los cobros de compra y avance, con el gasto que los respalda. */
const isMovement = (type: string) =>
  type === 'purchase' || type === 'cash_advance';

/** Relaciona un extracto con sus gastos y con el presupuesto de su categoría. */
export function GastosPresupuestoTab({
  statement,
  c,
}: GastosPresupuestoTabProps) {
  const { categories, periods } = useBudget();
  const { actions, dialogs } = useFindingActions(c, { categories, periods });
  const data = c.data;

  const scoped = useMemo(
    () => (data ? scopeToStatement(data, statement.id) : null),
    [data, statement.id]
  );
  if (!data || !scoped) return null;

  const comparison = compareWithBudget(
    data.statements,
    data.budgets,
    statement.paymentCategoryId,
    {
      period: data.period && { id: data.period.id, name: data.period.name },
      month: statement.paymentMonth,
      year: statement.paymentYear,
    }
  );
  const movements = scoped.result.lines.filter((l) => isMovement(l.line.type));
  const leftovers = scoped.result.leftovers.filter(isPendingLeftover);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <PaymentCategorySelect
          id={`category-${statement.id}`}
          value={statement.paymentCategoryId}
          categories={categories}
          onChange={(categoryId) =>
            void c.link(statement.id, { paymentCategoryId: categoryId })
          }
        />
      </div>

      <BudgetComparison comparison={comparison} />

      <section aria-label="Movimientos">
        <h3 className="mb-2 text-lg font-semibold">Movimientos</h3>
        {movements.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Este extracto no trae compras.
          </p>
        ) : (
          <ul className="divide-y divide-foreground/10 rounded-lg border border-foreground/10 [container-type:inline-size]">
            {movements.map((l) => (
              <LineRow
                key={l.line.key}
                l={l}
                statement={statement}
                cards={data.cards}
                actions={
                  l.expenses.length === 0 ? (
                    <span className="text-sm text-muted-foreground">
                      sin gasto asociado
                    </span>
                  ) : undefined
                }
              />
            ))}
          </ul>
        )}
      </section>

      {leftovers.length > 0 && (
        <section aria-label="Registrados pero no en el extracto">
          <h3 className="text-lg font-semibold">
            Registrados pero no en el extracto
          </h3>
          <p className="mb-2 text-sm text-muted-foreground">
            Gastos en esta tarjeta, dentro de las fechas del extracto, que el
            banco no cobra. No suman a lo que debes pagar.
          </p>
          <ul className="divide-y divide-foreground/10 rounded-lg border border-foreground/10 [container-type:inline-size]">
            {leftovers.map((s) => (
              <li
                key={s.key}
                className="grid grid-cols-[3.25rem_minmax(0,1fr)_auto] items-baseline gap-x-3 px-3 py-3 sm:px-4"
              >
                <span className="text-sm tabular-nums text-muted-foreground">
                  {shortDate(s.expense.date)}
                </span>
                <p className="min-w-0 break-words font-medium">
                  {s.expense.description}
                </p>
                <span className="whitespace-nowrap text-right font-medium tabular-nums">
                  {formatPesos(s.expense.amount)}
                </span>
                {s.type === 'duplicate' && s.twin && (
                  <p className="col-span-3 mt-1 text-sm text-muted-foreground sm:col-[2/4]">
                    Tienes otro igual que sí cobran: &quot;
                    {s.twin.description}&quot;, {shortDate(s.twin.date)}. Parece
                    registrado dos veces.
                  </p>
                )}
                <RowActions>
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
                </RowActions>
              </li>
            ))}
          </ul>
        </section>
      )}
      {dialogs}
    </div>
  );
}
