import type { AuditSummary as Summary } from '@/lib/card-statements/audit';

const chip =
  'rounded-full border border-foreground/15 px-3 py-1 text-sm tabular-nums';

/**
 * Los conteos de la auditoría. "Resueltas N de M": M son los cobros que
 * pedían una acción (resueltos más pendientes).
 */
export function AuditSummary({ summary }: { summary: Summary }) {
  const { byVerdict: v, states, leftovers } = summary;
  const total = states.resolved + states.pending;
  const chips = [
    `Cuadran ${summary.matches}`,
    `Tarjeta incorrecta ${v.wrong_card}`,
    `Tipo de pago incorrecto ${v.wrong_payment_method}`,
    `Valor distinto ${v.different_amount}`,
    `Sin registrar ${v.unregistered}`,
    `Sospechosos ${v.suspicious}`,
    `Resueltas ${states.resolved} de ${total}`,
    `Ignoradas ${states.ignored}`,
    `Para reclamar ${states.to_claim}`,
  ];
  if (leftovers.not_charged > 0)
    chips.push(`Registrados sin cobro ${leftovers.not_charged}`);
  if (leftovers.duplicate > 0) chips.push(`Repetidos ${leftovers.duplicate}`);
  return (
    <ul aria-label="Resumen de la auditoría" className="flex flex-wrap gap-2">
      {chips.map((text) => (
        <li key={text} className={chip}>
          {text}
        </li>
      ))}
    </ul>
  );
}
