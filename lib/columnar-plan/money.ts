import { COLUMNAR_LIMITS } from '@/types/columnar-plan';

// Los montos del cliente viven en centavos enteros (R8). La API los
// intercambia como strings decimales; nunca se usa parseFloat.

const MAX_CENTS = COLUMNAR_LIMITS.MAX_AMOUNT * 100;

export function parseDecimalToCents(
  str: string,
  opts: { allowNegative?: boolean } = {}
): number | null {
  const m = /^(-)?(\d{1,12})(?:\.(\d{1,2}))?$/.exec(str);
  if (!m) return null;
  if (m[1] && !opts.allowNegative) return null;
  const cents = Number(m[2]) * 100 + Number((m[3] ?? '').padEnd(2, '0') || 0);
  if (cents > MAX_CENTS) return null;
  return m[1] && cents !== 0 ? -cents : cents;
}

/** Saldo guardado (con signo) → centavos; ausente = 0. */
export function balanceToCents(balance: string | undefined): number {
  return parseDecimalToCents(balance ?? '0', { allowNegative: true }) ?? 0;
}

export function centsToDecimalString(cents: number): string {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const whole = Math.floor(abs / 100);
  const frac = abs % 100;
  return frac === 0
    ? `${sign}${whole}`
    : `${sign}${whole}.${String(frac).padStart(2, '0')}`;
}

const copFormatter = new Intl.NumberFormat('es-CO', {
  style: 'currency',
  currency: 'COP',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

export function formatCop(cents: number | bigint): string {
  const value = typeof cents === 'bigint' ? cents : BigInt(Math.round(cents));
  const negative = value < BigInt(0);
  const abs = negative ? -value : value;
  const hundred = BigInt(100);
  const pesos = abs / hundred;
  const frac = Number(abs % hundred);
  // Se formatea la parte entera como bigint para no perder precisión.
  let out = copFormatter.format(pesos);
  if (frac !== 0) out += `,${String(frac).padStart(2, '0')}`;
  return negative ? `-${out}` : out;
}
