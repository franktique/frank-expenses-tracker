import { fechaCorta, formatoPesos } from '@/lib/conciliacion/formato';
import {
  BANCO_LABELS,
  type ExtractoGuardado,
  type LineaConciliada,
} from '@/types/conciliacion';

type Motivo = 'doble' | 'pagado' | 'a_tiempo' | 'mal' | 'valor' | 'ajeno';

/** Por qué se reclama: "no lo reconozco" abre un caso de fraude. */
function motivoDe(l: LineaConciliada): Motivo {
  if (l.linea.cargo === 'saldo_mora') return 'pagado';
  if (l.linea.tipo === 'mora') return 'a_tiempo';
  const tiene = (t: string) => l.alertas.some((a) => a.tipo === t);
  if (tiene('doble_cobro')) return 'doble';
  if (tiene('interes_alto') || tiene('cuota_desfasada')) return 'mal';
  if (l.veredicto === 'monto_distinto') return 'valor';
  return 'ajeno';
}

const BOTON: Record<Motivo, string> = {
  doble: 'Me cobraron de más',
  pagado: 'Ya pagué',
  a_tiempo: 'Pagué a tiempo',
  mal: 'Está mal cobrado',
  valor: 'Me cobraron otro valor',
  ajeno: 'No lo reconozco',
};
export const botonReclamo = (l: LineaConciliada) => BOTON[motivoDe(l)];
export const esDobleCobro = (l: LineaConciliada) => motivoDe(l) === 'doble';

const FRASE: Record<Motivo, string> = {
  doble: 'Me cobraron más veces de las que compré:',
  pagado: 'Ya pagué este saldo y sigue apareciendo. Por favor aplíquenlo:',
  a_tiempo: 'Pagué a tiempo y me cobran por pagar tarde:',
  mal: 'La cuota o el interés no corresponden:',
  valor: 'Me cobraron un valor distinto al que compré:',
  ajeno: 'No reconozco:',
};

/** Mensaje listo para pegar en el chat del banco. */
export function textoReclamo(
  lineas: LineaConciliada[],
  e: ExtractoGuardado
): string {
  const mias = lineas.filter((l) => l.extractoId === e.id);
  const motivos = Array.from(new Set(mias.map(motivoDe)));
  const partes = motivos.map((m) => {
    const items = mias
      .filter((l) => motivoDe(l) === m)
      .map((l) => {
        const gasto = m === 'valor' ? l.gastos[0] : undefined;
        return (
          `- ${fechaCorta(l.linea.fecha, true)}, ${l.linea.descripcion}, ${formatoPesos(l.linea.valor)}` +
          (gasto ? ` (compré por ${formatoPesos(gasto.monto)})` : '')
        );
      });
    return `${FRASE[m]}\n${items.join('\n')}`;
  });
  return (
    `Hola, ${BANCO_LABELS[e.banco]}. Tengo un reclamo del extracto con corte al ${fechaCorta(e.corte, true)} ` +
    `de mi tarjeta terminada en ${e.ultimos4}.\n\n` +
    `${partes.join('\n\n')}\n\n` +
    `Por favor revisen y díganme el número del reclamo. Gracias.`
  );
}
