import { diasEntre, fechaCorta } from '@/lib/conciliacion/formato';

const hoy = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

/** Cuánto queda para pagar, en palabras. */
export function plazo(vence: string | null): {
  texto: string;
  urgente: boolean;
} {
  if (!vence) return { texto: 'Pago inmediato', urgente: true };
  const d = diasEntre(hoy(), vence);
  if (d < 0) return { texto: `Venció el ${fechaCorta(vence)}`, urgente: true };
  if (d === 0) return { texto: 'Vence hoy', urgente: true };
  if (d === 1) return { texto: 'Vence mañana', urgente: true };
  return { texto: `Vence el ${fechaCorta(vence)}`, urgente: d <= 3 };
}
