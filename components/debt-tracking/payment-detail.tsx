import { dueLabel } from '@/components/card-statements/due-label';
import { UpcomingInstallments } from '@/components/card-statements/upcoming-installments';
import { formatPesos, shortDate } from '@/lib/card-statements/format';
import { paymentBreakdown } from '@/lib/card-statements/payment-breakdown';
import { SUM_TOLERANCE } from '@/lib/card-statements/readers/common';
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
  nested,
}: {
  label: string;
  value: string;
  note?: string;
  strong?: boolean;
  /** Parte de la fila de arriba. */
  nested?: boolean;
}) {
  return (
    <div
      className={cn(
        'flex items-baseline justify-between gap-4 py-1.5',
        nested && 'pl-4'
      )}
    >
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
  const { obligations, credits } = breakdown;
  const difference = statement.minimumPayment - breakdown.total;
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
            label="Compras a 1 cuota"
            value={formatPesos(breakdown.singleInstallment)}
            strong
          />
          <Row
            label="Cuotas y obligaciones anteriores"
            value={formatPesos(obligations.total)}
            strong
          />
          <Row
            label="Diferidas en meses anteriores"
            value={formatPesos(obligations.previous)}
            nested
          />
          <Row
            label="Diferidas este mes (cuota 1)"
            value={formatPesos(obligations.current)}
            nested
          />
          <Row
            label="Saldo vencido"
            value={formatPesos(obligations.overdue)}
            nested
          />
          <Row
            label="Intereses, seguros y cargos"
            value={formatPesos(breakdown.fees)}
          />
          <Row
            label="Abonos y devoluciones"
            value={formatPesos(credits.applied)}
            note={
              credits.received > 0
                ? `recibidos en el periodo: ${formatPesos(credits.received)}`
                : undefined
            }
          />
          {Math.abs(difference) > SUM_TOLERANCE && (
            <Row
              label="Diferencia con el banco"
              value={formatPesos(difference)}
            />
          )}
          <Row
            label="Total a pagar este mes"
            value={formatPesos(statement.minimumPayment)}
            note="es el pago mínimo del banco"
            strong
          />
        </dl>
      </section>

      {breakdown.deferredItems.length > 0 && (
        <section aria-labelledby="deferred-purchases" className="space-y-2">
          <h3 id="deferred-purchases" className="text-sm font-semibold">
            Cuotas diferidas
          </h3>
          <ul className="divide-y divide-foreground/10 rounded-lg border border-foreground/10">
            {breakdown.deferredItems.map((item) => (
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
