import { centavos } from '../formato';
import type {
  ControlSuma,
  ExtractoLeido,
  LineaExtracto,
} from '@/types/conciliacion';
import type { Pagina } from '../texto';

/** Los bancos redondean cada renglón: hasta $10 por extracto es redondeo. */
export const TOLERANCIA_SUMA = 10;

export class LecturaError extends Error {}

export interface Lector {
  reconoce: (paginas: Pagina[]) => boolean;
  leer: (paginas: Pagina[]) => ExtractoLeido;
}

export function control(
  nombre: string,
  calculado: number,
  impreso: number
): ControlSuma {
  return {
    nombre,
    calculado: centavos(calculado),
    impreso: centavos(impreso),
    cuadra: Math.abs(calculado - impreso) <= TOLERANCIA_SUMA,
  };
}

export const sumar = <T>(xs: T[], f: (x: T) => number) =>
  centavos(xs.reduce((s, x) => s + f(x), 0));

/** Lo que una línea pone en el pago del mes. */
export function aPagar(l: LineaExtracto): number {
  if (l.tipo === 'pago' || l.prepagada) return 0;
  return centavos(l.capital + l.interes + l.comision);
}

/** Da a cada línea una llave que no cambia si se vuelve a subir el PDF. */
export function conLlaves(
  lineas: Omit<LineaExtracto, 'key'>[]
): LineaExtracto[] {
  const vistas = new Map<string, number>();
  return lineas.map((l) => {
    const base = [l.tipo, l.fecha, l.descripcion.toLowerCase(), l.valor].join(
      '|'
    );
    const n = (vistas.get(base) ?? 0) + 1;
    vistas.set(base, n);
    return { ...l, key: n === 1 ? base : `${base}|${n}` };
  });
}

export function textoDe(paginas: Pagina[]): string {
  return paginas.map((p) => p.map((r) => r.texto).join('\n')).join('\n');
}

export function exigir(
  texto: string,
  patron: RegExp,
  que: string
): RegExpExecArray {
  const m = patron.exec(texto);
  if (!m) throw new LecturaError(`No encontré ${que} en el extracto`);
  return m;
}
