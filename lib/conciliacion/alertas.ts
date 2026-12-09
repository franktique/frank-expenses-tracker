import type {
  Alerta,
  ExtractoGuardado,
  LineaExtracto,
} from '@/types/conciliacion';
import { diasEntre, fechaCorta, formatoPesos } from './formato';

/** Cuántos cortes han pasado desde la compra, contando el primero. */
export function cuotaEsperada(fecha: string, corte: string): number {
  const dia = +corte.slice(8, 10);
  const meses =
    (+corte.slice(0, 4) - +fecha.slice(0, 4)) * 12 +
    (+corte.slice(5, 7) - +fecha.slice(5, 7));
  return meses + (+fecha.slice(8, 10) <= dia ? 1 : 0);
}

export const tasaMensual = (efectivaAnual: number) =>
  Math.pow(1 + efectivaAnual / 100, 1 / 12) - 1;

/** Interés que se pagará hasta terminar, con abonos iguales a capital. */
export function interesTotal(
  valor: number,
  cuotas: number,
  mensual: number
): number {
  return (valor * mensual * (cuotas + 1)) / 2;
}

/** Avisos que dependen solo de la línea. */
export function alertasDeLinea(
  l: LineaExtracto,
  e: ExtractoGuardado
): Alerta[] {
  if (l.tipo === 'mora') {
    if (l.cargo === 'saldo_mora') {
      const hayPago = e.lineas.some((x) => x.tipo === 'pago');
      return [
        {
          tipo: 'saldo_mora',
          grave: true,
          texto: hayPago
            ? 'El banco dice que el mes pasado quedó una parte sin pagar.'
            : 'El banco no registra ningún pago en este extracto. Si pagaste, pide que lo apliquen.',
        },
      ];
    }
    return [
      {
        tipo: 'mora',
        grave: true,
        texto:
          'Interés por pagar tarde. Se evita pagando antes de la fecha límite.',
      },
    ];
  }
  if (l.tipo !== 'compra' && l.tipo !== 'avance') return [];

  const alertas: Alerta[] = [];
  const { cuota, cuotas } = l;

  if (/^compra (inter)?nacional$/i.test(l.descripcion.trim())) {
    alertas.push({
      tipo: 'comercio_sin_nombre',
      grave: true,
      texto: 'El banco no dice en qué comercio fue.',
    });
  }
  if (cuota && cuotas && cuotas > 1) {
    const esperada = cuotaEsperada(l.fecha, e.corte);
    if (Math.abs(cuota - esperada) >= 2) {
      alertas.push({
        tipo: 'cuota_desfasada',
        grave: true,
        texto: `Por la fecha debería ir en la cuota ${esperada} de ${cuotas}, y cobran la ${cuota}.`,
      });
    }
    if (cuota === 1) {
      // Nu imprime la tasa mensual; los demás, efectiva anual.
      const mensual =
        l.tasa === null
          ? null
          : e.banco === 'nu'
            ? l.tasa / 100
            : tasaMensual(l.tasa);
      alertas.push({
        tipo: 'diferida',
        grave: false,
        texto:
          `Quedó a ${cuotas} cuotas.` +
          (mensual
            ? ` Terminarla de pagar así cuesta unos ${formatoPesos(Math.round(interesTotal(l.valor, cuotas, mensual) / 1000) * 1000)} en intereses.`
            : ''),
      });
    }
  }
  if (l.interes > 0) {
    if (cuotas === 1) {
      alertas.push({
        tipo: 'interes_alto',
        grave: true,
        texto: `Cobran ${formatoPesos(l.interes)} de interés por una compra a 1 cuota.`,
      });
    } else if (l.tasa !== null && e.banco === 'nu') {
      // En la cuota 2 Nu cobra también el interés del primer mes.
      const meses = cuota === 2 ? 2 : 1;
      const esperado = ((l.saldo + l.capital) * l.tasa * meses) / 100;
      if (l.interes > esperado * 1.15 + 100) {
        alertas.push({
          tipo: 'interes_alto',
          grave: true,
          texto: `Cobran ${formatoPesos(l.interes)} de interés; a la tasa impresa serían ${formatoPesos(esperado)}.`,
        });
      }
    }
  }
  return alertas;
}

/** El mismo cobro dos veces en uno o dos días. */
export function textoDobleCobro(fechas: string[], registrados: number): string {
  const distintas = [...new Set(fechas)].sort();
  const cuando =
    distintas.length === 1
      ? `el ${fechaCorta(distintas[0])}`
      : `entre el ${fechaCorta(distintas[0])} y el ${fechaCorta(distintas[distintas.length - 1])}`;
  const tienes =
    registrados === 0
      ? 'no registraste ninguno'
      : registrados === 1
        ? 'registraste 1'
        : `registraste ${registrados}`;
  return `Cobrado ${fechas.length} veces ${cuando}, y tú ${tienes}.`;
}

export const casiElMismoDia = (a: string, b: string) =>
  Math.abs(diasEntre(a, b)) <= 1;
