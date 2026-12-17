import { dueLabel } from '@/components/card-statements/due-label';
import { UpcomingInstallments } from '@/components/card-statements/upcoming-installments';
import { formatPesos, shortDate } from '@/lib/card-statements/format';
import { paymentBreakdown } from '@/lib/card-statements/payment-breakdown';
import { cn } from '@/lib/utils';
import type { ReconciledLine, StoredStatement } from '@/types/card-statements';

interface PaymentDetailProps {
  statement: StoredStatement;
  /** Los cobros de este extracto, para lo que ya queda comprometido. */
  lines: ReconciledLine[];
  /** YYYY-MM-DD; sin él se usa el día de hoy. */
  today?: string;
}

function Row({
  label,
  value,
  note,
  strong,
}: {
  label: string;
  value: string;
  note?: string;
  strong?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <dt className="text-sm text-muted-foreground">
        {label}
        {note && <span className="ml-2 text-xs">{note}</span>}
      </dt>
      <dd
        className={cn(
          'text-right tabular-nums',
          strong ? 'text-base font-semibold' : 'text-sm'
        )}
      >
        {value}
      </dd>
    </div>
  );
}

/** Lo que se debe pagar de un extracto y de dónde sale. */
export function PaymentDetail({ statement, lines, today }: PaymentDetailProps) {
  const due = dueLabel(statement.dueDate, today);
  const breakdown = paymentBreakdown(statement.lines);
  return (
    <div className="space-y-5" data-testid="payment-detail">
      <dl className="divide-y divide-foreground/10 rounded-lg border border-foreground/10 px-4">
        <Row label="Fecha de corte" value={shortDate(statement.cutoff, true)} />
        <Row
          label="Periodo del extracto"
          value={`${shortDate(statement.start, true)} al ${shortDate(statement.cutoff, true)}`}
        />
        <div className="flex items-baseline justify-between gap-4 py-1.5">
          <dt className="text-sm text-muted-foreground">Fecha límite</dt>
          <dd
            className={cn(
              'text-sm',
              due.urgent && 'font-medium text-red-700 dark:text-red-400'
            )}
          >
            {due.text}
          </dd>
        </div>
        <Row
          label="Pago total"
          value={formatPesos(statement.totalPayment)}
          strong
        />
        <Row
          label="Pago mínimo"
          value={formatPesos(statement.minimumPayment)}
          strong
        />
        <Row
          label="Saldo total"
          value={formatPesos(statement.totalBalance)}
          note={
            statement.totalBalanceSource === 'printed'
              ? 'impreso por el banco'
              : 'calculado'
          }
        />
      </dl>

      <section aria-labelledby="payment-breakdown" className="space-y-2">
        <h3 id="payment-breakdown" className="text-sm font-semibold">
          De dónde sale el pago
        </h3>
        <dl className="divide-y divide-foreground/10 rounded-lg border border-foreground/10 px-4">
          <Row
            label="Compras del periodo"
            value={formatPesos(breakdown.purchases)}
          />
          <Row
            label="Cuotas diferidas"
            value={formatPesos(breakdown.deferred.total)}
          />
          <Row label="Intereses" value={formatPesos(breakdown.interest)} />
          <Row
            label="Seguros y cargos"
            value={formatPesos(breakdown.charges)}
          />
          <Row
            label="Abonos y devoluciones"
            value={formatPesos(breakdown.credits)}
          />
        </dl>
      </section>

      {breakdown.deferred.items.length > 0 && (
        <section aria-labelledby="deferred-purchases" className="space-y-2">
          <h3 id="deferred-purchases" className="text-sm font-semibold">
            Cuotas diferidas
          </h3>
          <ul className="divide-y divide-foreground/10 rounded-lg border border-foreground/10">
            {breakdown.deferred.items.map((item) => (
              <li
                key={item.key}
                className="@md:grid-cols-4 grid grid-cols-2 gap-x-4 gap-y-1 px-4 py-3 text-sm"
              >
                <span className="@md:col-span-1 col-span-2 font-medium">
                  {item.description}
                </span>
                <span className="tabular-nums">
                  {item.installment} de {item.installments}
                </span>
                <span className="tabular-nums">
                  <span className="text-xs text-muted-foreground">
                    Cuota del periodo{' '}
                  </span>
                  {formatPesos(item.due)}
                </span>
                <span className="tabular-nums">
                  <span className="text-xs text-muted-foreground">
                    Saldo pendiente{' '}
                  </span>
                  {formatPesos(item.balance)}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <UpcomingInstallments lines={lines} />
    </div>
  );
}
