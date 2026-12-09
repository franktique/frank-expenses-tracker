import { pendiente, pendienteSobrante } from '@/lib/conciliacion/conciliar';
import type {
  GastoSobrante,
  LineaConciliada,
  ResultadoConciliacion,
} from '@/types/conciliacion';

/** Las partes en que se divide lo que cobra el banco. */
export type Cubeta =
  | 'alerta'
  | 'reclamo'
  | 'tarjeta'
  | 'falta'
  | 'valor'
  | 'cuadra'
  | 'aceptado'
  | 'banco'
  | 'viejo';

export const CUBETAS: Record<
  Cubeta,
  { nombre: string; barra: string; texto: string }
> = {
  alerta: {
    nombre: 'En duda',
    barra: 'bg-red-600 dark:bg-red-500',
    texto: 'text-red-700 dark:text-red-400',
  },
  reclamo: {
    nombre: 'Por reclamar',
    barra: 'bg-rose-400 dark:bg-rose-300',
    texto: 'text-rose-700 dark:text-rose-300',
  },
  tarjeta: {
    nombre: 'En otra tarjeta',
    barra: 'bg-amber-500',
    texto: 'text-amber-700 dark:text-amber-400',
  },
  falta: {
    nombre: 'Sin registrar',
    barra: 'bg-blue-600 dark:bg-blue-500',
    texto: 'text-blue-700 dark:text-blue-400',
  },
  valor: {
    nombre: 'Por otro valor',
    barra: 'bg-violet-600 dark:bg-violet-500',
    texto: 'text-violet-700 dark:text-violet-400',
  },
  cuadra: {
    nombre: 'Cuadra',
    barra: 'bg-emerald-600 dark:bg-emerald-500',
    texto: 'text-emerald-700 dark:text-emerald-400',
  },
  aceptado: {
    nombre: 'Aceptados',
    barra: 'bg-emerald-300 dark:bg-emerald-800',
    texto: 'text-emerald-700 dark:text-emerald-400',
  },
  banco: {
    nombre: 'Del banco',
    barra: 'bg-slate-500',
    texto: 'text-slate-600 dark:text-slate-400',
  },
  viejo: {
    nombre: 'De antes',
    barra: 'bg-slate-300 dark:bg-slate-700',
    texto: 'text-slate-600 dark:text-slate-400',
  },
};

export const ORDEN_CUBETAS: Cubeta[] = [
  'alerta',
  'tarjeta',
  'falta',
  'valor',
  'cuadra',
  'aceptado',
  'reclamo',
  'banco',
  'viejo',
];

/** null para los pagos: no son algo que el banco cobre. */
export function cubetaDe(l: LineaConciliada): Cubeta | null {
  if (l.veredicto === 'pago') return null;
  if (l.decision === 'reclamar') return 'reclamo';
  // Aceptar un cobro no es tenerlo registrado: no se suma a lo que cuadra.
  if (l.decision === 'correcto' && l.veredicto !== 'cuadra') return 'aceptado';
  switch (l.veredicto) {
    case 'sospechoso':
      return 'alerta';
    case 'tarjeta_equivocada':
      return 'tarjeta';
    case 'no_registrado':
      return 'falta';
    case 'monto_distinto':
      return 'valor';
    case 'sin_historial':
      return 'viejo';
    case 'cargo_banco':
      return l.linea.tipo === 'mora' ? 'alerta' : 'banco';
    default:
      return 'cuadra';
  }
}

export interface Grupos {
  sospechosos: LineaConciliada[];
  otraTarjeta: LineaConciliada[];
  porConfirmar: LineaConciliada[];
  noRegistrados: LineaConciliada[];
  otroValor: LineaConciliada[];
  saldoMora: LineaConciliada[];
  mora: LineaConciliada[];
  sobrantes: GastoSobrante[];
  reclamos: LineaConciliada[];
  cuadran: LineaConciliada[];
  porValor: LineaConciliada[];
  aceptados: LineaConciliada[];
  banco: LineaConciliada[];
  viejos: LineaConciliada[];
  pagos: LineaConciliada[];
}

/** Cada línea cae en un solo grupo. */
export function agrupar(r: ResultadoConciliacion): Grupos {
  const g: Grupos = {
    sospechosos: [],
    otraTarjeta: [],
    porConfirmar: [],
    noRegistrados: [],
    otroValor: [],
    saldoMora: [],
    mora: [],
    sobrantes: r.sobrantes.filter(pendienteSobrante),
    reclamos: [],
    cuadran: [],
    porValor: [],
    aceptados: [],
    banco: [],
    viejos: [],
    pagos: [],
  };
  for (const l of r.lineas) {
    if (l.veredicto === 'pago') g.pagos.push(l);
    else if (l.decision === 'reclamar') g.reclamos.push(l);
    else if (!pendiente(l)) {
      if (l.veredicto === 'cuadra')
        (l.soloPorValor && !l.decision ? g.porValor : g.cuadran).push(l);
      else if (l.decision === 'correcto') g.aceptados.push(l);
      else if (l.veredicto === 'cargo_banco') g.banco.push(l);
      else g.viejos.push(l);
    } else if (l.linea.cargo === 'saldo_mora') g.saldoMora.push(l);
    else if (l.linea.tipo === 'mora') g.mora.push(l);
    else if (l.veredicto === 'sospechoso') g.sospechosos.push(l);
    else if (l.veredicto === 'tarjeta_equivocada') g.otraTarjeta.push(l);
    else if (l.veredicto === 'monto_distinto') g.otroValor.push(l);
    else if (l.candidato) g.porConfirmar.push(l);
    else g.noRegistrados.push(l);
  }
  const porMonto = (a: LineaConciliada, b: LineaConciliada) =>
    b.aPagar - a.aPagar;
  for (const lista of [
    g.sospechosos,
    g.otraTarjeta,
    g.porConfirmar,
    g.noRegistrados,
    g.otroValor,
    g.saldoMora,
    g.mora,
    g.reclamos,
  ]) {
    lista.sort(porMonto);
  }
  for (const lista of [
    g.cuadran,
    g.porValor,
    g.aceptados,
    g.banco,
    g.viejos,
    g.pagos,
  ]) {
    lista.sort((a, b) => (a.linea.fecha < b.linea.fecha ? 1 : -1));
  }
  return g;
}

export const totalAPagar = (ls: LineaConciliada[]) =>
  ls.reduce((s, l) => s + l.aPagar, 0);

/** La plata en duda: de un gasto con otro valor, solo la diferencia. */
export const porAclararDe = (l: LineaConciliada) =>
  l.veredicto === 'monto_distinto' && l.gastos[0]
    ? Math.min(l.aPagar, Math.abs(l.linea.valor - l.gastos[0].monto))
    : l.aPagar;

export const totalPorAclarar = (ls: LineaConciliada[]) =>
  ls.reduce((s, l) => s + porAclararDe(l), 0);

/** Cuánto pone cada parte en lo que cobra el banco. Siempre suma el total. */
export function montosDe(ls: LineaConciliada[]): Map<Cubeta, number> {
  const montos = new Map<Cubeta, number>();
  const sumar = (c: Cubeta, v: number) =>
    v > 0 && montos.set(c, (montos.get(c) ?? 0) + v);
  for (const l of ls) {
    const c = cubetaDe(l);
    if (!c) continue;
    const duda = c === 'valor' ? porAclararDe(l) : l.aPagar;
    sumar(c, duda);
    // De un gasto con otro valor, lo que sí registraste cuadra.
    sumar('cuadra', l.aPagar - duda);
  }
  return montos;
}
