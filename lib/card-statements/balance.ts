import { toCents } from './format';
import type { ParsedStatement } from '@/types/card-statements';

export interface TotalBalance {
  totalBalance: number;
  totalBalanceSource: 'printed' | 'computed';
}

/** Lo que `totalBalanceOf` necesita de un extracto; las filas viejas no traen el saldo. */
type BalanceInput = Pick<ParsedStatement, 'minimumPayment' | 'lines'> &
  Partial<Pick<ParsedStatement, 'totalBalance' | 'totalBalanceSource'>>;

/**
 * Deuda total de la tarjeta al corte. Gana el valor impreso; si no hay,
 * pago mínimo impreso + saldo pendiente de las compras diferidas.
 */
export function totalBalanceOf(parsed: BalanceInput): TotalBalance {
  if (
    parsed.totalBalanceSource === 'printed' &&
    typeof parsed.totalBalance === 'number'
  ) {
    return { totalBalance: parsed.totalBalance, totalBalanceSource: 'printed' };
  }
  const deferred = parsed.lines
    .filter((l) => (l.installments ?? 0) > 1)
    .reduce((sum, l) => sum + l.balance, 0);
  return {
    totalBalance: toCents(parsed.minimumPayment + deferred),
    totalBalanceSource: 'computed',
  };
}
