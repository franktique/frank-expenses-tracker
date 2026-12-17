import { formatPesos } from '@/lib/card-statements/format';
import type { BudgetComparison as Comparison } from '@/lib/card-statements/budget-comparison';
import { cn } from '@/lib/utils';

const money = (value: number | null) =>
  value === null ? '—' : formatPesos(value);

function Row({
  label,
  value,
  strong,
  tone,
}: {
  label: string;
  value: string;
  strong?: boolean;
  tone?: 'good' | 'bad';
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          'text-right text-sm tabular-nums',
          strong && 'text-base font-semibold',
          tone === 'good' && 'text-emerald-700 dark:text-emerald-400',
          tone === 'bad' && 'text-red-700 dark:text-red-400'
        )}
      >
        {value}
      </dd>
    </div>
  );
}

function differenceText(diff: number | null) {
  if (diff === null) return { value: '—' };
  if (diff >= 0) return { value: `Alcanza, sobran ${formatPesos(diff)}` };
  return {
    value: `No alcanza, faltan ${formatPesos(-diff)}`,
    tone: 'bad' as const,
  };
}

function Block({
  title,
  payment,
  expected,
  paid,
  diff,
  remaining,
}: {
  title: string;
  payment: number;
  expected: number | null;
  paid: number | null;
  diff: number | null;
  remaining: number | null;
}) {
  const difference = differenceText(diff);
  return (
    <section
      aria-label={title}
      className="rounded-lg border border-foreground/10 px-4"
    >
      <h3 className="pt-3 text-sm font-medium">{title}</h3>
      <dl className="divide-y divide-foreground/10">
        <Row label="Del extracto" value={formatPesos(payment)} strong />
        <Row label="Presupuestado" value={money(expected)} />
        <Row label="Pagado en el periodo" value={money(paid)} />
        <Row
          label="Diferencia con el presupuesto"
          value={difference.value}
          tone={difference.tone}
        />
        <Row label="Por pagar" value={money(remaining)} />
      </dl>
    </section>
  );
}

/** Pago total y mínimo frente a lo presupuestado y lo pagado en la categoría. */
export function BudgetComparison({
  comparison,
}: {
  comparison: Comparison | null;
}) {
  if (!comparison) {
    return (
      <p
        className="rounded-lg border border-amber-600/30 px-4 py-3 text-sm text-amber-700 dark:text-amber-400"
        data-testid="budget-comparison"
      >
        Elige la categoría de pago para compararla con tu presupuesto.
      </p>
    );
  }
  const count = comparison.statementIds.length;
  return (
    <div className="space-y-3" data-testid="budget-comparison">
      <p className="text-sm font-medium">
        {comparison.period
          ? `Periodo: ${comparison.period.name}`
          : 'sin periodo'}
      </p>
      {count > 1 && (
        <p className="text-sm text-muted-foreground">
          Incluye {count} extractos que se pagan con esta categoría
        </p>
      )}
      {!comparison.period && (
        <p className="text-sm text-muted-foreground">
          Crea el periodo del mes en que vence el extracto para ver el
          presupuesto.
        </p>
      )}
      <div className="grid gap-3 [@container(min-width:32rem)]:grid-cols-2">
        <Block
          title="Pago total"
          payment={comparison.totalPayment}
          expected={comparison.expected}
          paid={comparison.paid}
          diff={comparison.diffTotal}
          remaining={comparison.remainingTotal}
        />
        <Block
          title="Pago mínimo"
          payment={comparison.minimumPayment}
          expected={comparison.expected}
          paid={comparison.paid}
          diff={comparison.diffMinimum}
          remaining={comparison.remainingMinimum}
        />
      </div>
    </div>
  );
}
