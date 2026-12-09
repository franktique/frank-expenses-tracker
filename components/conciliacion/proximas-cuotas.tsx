import { formatoPesos } from '@/lib/conciliacion/formato';
import type { LineaConciliada } from '@/types/conciliacion';

/** Capital de cuotas que ya está comprometido para el mes siguiente. */
export function ProximasCuotas({ lineas }: { lineas: LineaConciliada[] }) {
  const vivas = lineas.filter(
    ({ linea: l }) => l.cuota && l.cuotas && l.cuota < l.cuotas && l.saldo > 0
  );
  if (!vivas.length) return null;
  const total = vivas.reduce(
    (s, l) => s + Math.min(l.linea.saldo, l.linea.capital),
    0
  );
  const saldo = vivas.reduce((s, l) => s + l.linea.saldo, 0);
  return (
    <p className="text-sm text-muted-foreground">
      El mes entrante ya tienes comprometidos{' '}
      <span className="font-medium tabular-nums text-foreground">
        {formatoPesos(total)}
      </span>{' '}
      en cuotas de {vivas.length} compras, más intereses. De ellas todavía debes{' '}
      <span className="tabular-nums">{formatoPesos(saldo)}</span>.
    </p>
  );
}
