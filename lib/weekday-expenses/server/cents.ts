import type { CountedAmount } from '@/types/weekday-expenses';

function exact(cents: number): number {
  if (!Number.isSafeInteger(cents)) {
    throw new RangeError('Amount in cents is not a safe integer');
  }
  return cents;
}

/** Reads the text the database returns for an amount in cents. */
export function parseCents(text: string): number {
  return exact(Number(text));
}

export function addCents(a: number, b: number): number {
  return exact(a + b);
}

export function addCounted(target: CountedAmount, added: CountedAmount): void {
  target.count += added.count;
  target.amountCents = addCents(target.amountCents, added.amountCents);
}
