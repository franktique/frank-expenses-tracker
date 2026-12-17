import { daysBetween, shortDate } from '@/lib/card-statements/format';

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Cuánto queda para pagar, en palabras. */
export function dueLabel(
  dueDate: string | null,
  now: string = today()
): {
  text: string;
  urgent: boolean;
} {
  if (!dueDate) return { text: 'Pago inmediato', urgent: true };
  const d = daysBetween(now, dueDate);
  if (d < 0) return { text: `Venció el ${shortDate(dueDate)}`, urgent: true };
  if (d === 0) return { text: 'Vence hoy', urgent: true };
  if (d === 1) return { text: 'Vence mañana', urgent: true };
  return { text: `Vence el ${shortDate(dueDate)}`, urgent: d <= 3 };
}
