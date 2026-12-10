import { formatPesos } from '@/lib/card-statements/format';
import type { ReconciledLine } from '@/types/card-statements';

/** Capital de cuotas que ya está comprometido para el mes siguiente. */
export function UpcomingInstallments({ lines }: { lines: ReconciledLine[] }) {
  const unpaid = lines.filter(
    ({ line: l }) =>
      l.installment &&
      l.installments &&
      l.installment < l.installments &&
      l.balance > 0
  );
  if (!unpaid.length) return null;
  const total = unpaid.reduce(
    (s, l) => s + Math.min(l.line.balance, l.line.principal),
    0
  );
  const balance = unpaid.reduce((s, l) => s + l.line.balance, 0);
  return (
    <p className="text-sm text-muted-foreground">
      El mes entrante ya tienes comprometidos{' '}
      <span className="font-medium tabular-nums text-foreground">
        {formatPesos(total)}
      </span>{' '}
      en cuotas de {unpaid.length} compras, más intereses. De ellas todavía
      debes <span className="tabular-nums">{formatPesos(balance)}</span>.
    </p>
  );
}
