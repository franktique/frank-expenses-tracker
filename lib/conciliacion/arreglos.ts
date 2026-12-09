import type { ExtractoGuardado, LineaConciliada } from '@/types/conciliacion';

/** Lo que un botón le cambia a un gasto, en el formato de /api/expenses. */
export interface CambioGasto {
  credit_card_id?: string | null;
  payment_method?: 'credit' | 'debit' | 'cash';
  amount?: number;
  date?: string;
}

/** Lo que el extracto sabe de un gasto que falta: el resto lo pone el dueño. */
export interface GastoDelBanco {
  date: string;
  payment_method: 'credit';
  amount: number;
  credit_card_id: string;
}

const yaDecidido = 'Ya dijiste qué pasa con este cobro';
const no = (motivo: string): never => {
  throw new Error(motivo);
};

/** Pone el gasto en la tarjeta que lo cobra. */
export function arregloMover(
  l: LineaConciliada,
  e: ExtractoGuardado
): CambioGasto {
  if (l.decision) return no(yaDecidido);
  if (l.veredicto !== 'tarjeta_equivocada' || !l.gastos[0])
    return no('Este cobro no está en otra tarjeta');
  if (!e.creditCardId) return no('El extracto no tiene tarjeta en la app');
  return { credit_card_id: e.creditCardId, payment_method: 'credit' };
}

/** Deja el gasto con el valor que cobra el banco. */
export function arregloCorregir(l: LineaConciliada): CambioGasto {
  if (l.decision) return no(yaDecidido);
  if (l.veredicto !== 'monto_distinto' || !l.gastos[0])
    return no('Este cobro no tiene otro valor');
  return { amount: Math.round(l.linea.valor) };
}

/** Registra la compra que falta. Nunca una que ya tiene gasto. */
export function arregloRegistrar(
  l: LineaConciliada,
  e: ExtractoGuardado
): GastoDelBanco {
  if (l.decision) return no(yaDecidido);
  if (l.gastos.length) return no('Este cobro ya tiene un gasto');
  if (l.veredicto !== 'no_registrado' && l.veredicto !== 'sospechoso')
    return no('Este cobro no es una compra por registrar');
  if (!e.creditCardId) return no('El extracto no tiene tarjeta en la app');
  return {
    date: l.linea.fecha,
    payment_method: 'credit',
    amount: Math.round(l.linea.valor),
    credit_card_id: e.creditCardId,
  };
}
