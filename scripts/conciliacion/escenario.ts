/**
 * Arma gastos registrados a partir de extractos: uno por compra, todos bien
 * (control), o con errores puestos a propósito. Solo para pruebas.
 */
import type {
  ExtractoGuardado,
  GastoRegistrado,
  Veredicto,
} from '../../types/conciliacion';
import { sumarDias } from '../../lib/conciliacion/formato';
import { aPagar } from '../../lib/conciliacion/lectores/comun';

/** Desde esta fecha "se lleva" la app; lo anterior no tiene historial. */
export const INICIO_HISTORIAL = '2026-08-01';

const CATEGORIAS: [RegExp, string][] = [
  [/tienda|mercado|fruver/i, 'Mercado'],
  [/\beds\b|peaje|pass/i, 'Carro'],
  [/drog|farma|medic/i, 'Salud'],
  [/claude|google|netflix|amazon/i, 'Suscripciones'],
  [/restaur|cafe|pizza|grill/i, 'Restaurantes'],
];
export const CATEGORIA_OTROS = 'Compras';
export const NOMBRES_CATEGORIAS = [
  ...CATEGORIAS.map(([, n]) => n),
  CATEGORIA_OTROS,
];

const categoriaDe = (d: string) =>
  CATEGORIAS.find(([r]) => r.test(d))?.[1] ?? CATEGORIA_OTROS;

export interface Plantado {
  error: string;
  /** `${extractoId}#${key}`; o el id del gasto para los sobrantes. */
  donde: string;
  espera: Veredicto | 'no_cobrado' | 'duplicado_app';
  alerta?: string;
}

export interface Escenario {
  gastos: GastoRegistrado[];
  plantados: Plantado[];
}

interface Origen {
  extracto: ExtractoGuardado;
  key: string;
  valor: number;
  gasto: GastoRegistrado;
}

const origenes = (extractos: ExtractoGuardado[], desde: string): Origen[] =>
  extractos.flatMap((extracto) =>
    extracto.lineas
      .filter(
        (l) => (l.tipo === 'compra' || l.tipo === 'avance') && l.fecha >= desde
      )
      .map((l, i) => ({
        extracto,
        key: l.key,
        valor: l.valor,
        gasto: {
          id: `g-${extracto.ultimos4}-${i}`,
          fecha: l.fecha,
          descripcion: l.descripcion,
          tienda: null,
          monto: Math.round(l.valor),
          metodo: 'credit',
          creditCardId: extracto.creditCardId,
          categoriaId: categoriaDe(l.descripcion),
          categoria: categoriaDe(l.descripcion),
          periodo: l.fecha.slice(0, 7),
          pendiente: false,
        },
      }))
  );

/** Todo registrado como es: no debe aparecer ningún hallazgo de registro. */
export function escenarioLimpio(extractos: ExtractoGuardado[]): Escenario {
  return {
    gastos: origenes(extractos, '0000').map((o) => o.gasto),
    plantados: [],
  };
}

/** Errores típicos de registrar a mano, siempre los mismos. */
export function escenarioConErrores(extractos: ExtractoGuardado[]): Escenario {
  const todos = origenes(extractos, INICIO_HISTORIAL);
  const veces = new Map<number, number>();
  todos.forEach((o) => veces.set(o.valor, (veces.get(o.valor) ?? 0) + 1));
  // Valores únicos y con nombre: el error plantado no se confunde con otro cobro.
  const limpios = todos
    .filter((o) => {
      const l = o.extracto.lineas.find((x) => x.key === o.key)!;
      return (
        veces.get(o.valor) === 1 &&
        (l.cuotas ?? 1) === 1 &&
        aPagar(l) > 0 &&
        l.interes === 0 &&
        !/^compra nacional$/i.test(l.descripcion)
      );
    })
    .sort((a, b) => (a.gasto.id < b.gasto.id ? -1 : 1));
  const tomar = (n: number) =>
    Array.from(
      { length: n },
      () => limpios.splice(Math.floor(limpios.length / 2), 1)[0]
    );

  const borrar = new Set<string>();
  const extra: GastoRegistrado[] = [];
  const plantados: Plantado[] = [];
  const donde = (o: Origen) => `${o.extracto.id}#${o.key}`;

  tomar(3).forEach((o) => {
    const otra = extractos.find((e) => e.id !== o.extracto.id)!;
    o.gasto.creditCardId = otra.creditCardId;
    plantados.push({
      error: 'en otra tarjeta',
      donde: donde(o),
      espera: 'tarjeta_equivocada',
    });
  });
  tomar(1).forEach((o) => {
    o.gasto.creditCardId = null;
    plantados.push({
      error: 'crédito sin tarjeta',
      donde: donde(o),
      espera: 'tarjeta_equivocada',
    });
  });
  tomar(1).forEach((o) => {
    o.gasto.creditCardId = null;
    o.gasto.metodo = 'cash';
    plantados.push({
      error: 'como efectivo',
      donde: donde(o),
      espera: 'tarjeta_equivocada',
    });
  });
  tomar(5).forEach((o) => {
    borrar.add(o.gasto.id);
    plantados.push({
      error: 'sin registrar',
      donde: donde(o),
      espera: 'no_registrado',
    });
  });
  tomar(2).forEach((o) => {
    o.gasto.monto = Math.round(o.valor * 0.9);
    plantados.push({
      error: 'monto mal escrito',
      donde: donde(o),
      espera: 'monto_distinto',
    });
  });
  tomar(1).forEach((o) => {
    const copia = { ...o.gasto, id: `${o.gasto.id}-bis` };
    extra.push(copia);
    plantados.push({
      error: 'registrado dos veces',
      donde: `${o.gasto.id}|${copia.id}`,
      espera: 'duplicado_app',
    });
  });
  tomar(1).forEach((o) => {
    const g: GastoRegistrado = {
      ...o.gasto,
      id: 'g-no-cobrado',
      fecha: sumarDias(o.extracto.desde, 8),
      descripcion: 'Ferretería La Esquina',
      monto: 83_217,
    };
    extra.push(g);
    plantados.push({
      error: 'el banco no lo cobró',
      donde: g.id,
      espera: 'no_cobrado',
    });
  });
  // Dos cobros iguales el mismo día de los que solo se registró uno.
  const par = todos.find((o) =>
    todos.some(
      (x) =>
        x !== o && x.key === `${o.key}|2` && x.extracto.id === o.extracto.id
    )
  );
  if (par) {
    const gemelo = todos.find(
      (x) => x.key === `${par.key}|2` && x.extracto.id === par.extracto.id
    )!;
    borrar.add(gemelo.gasto.id);
    plantados.push({
      error: 'doble cobro',
      donde: `${donde(par)}~${donde(gemelo)}`,
      espera: 'sospechoso',
      alerta: 'doble_cobro',
    });
  }
  todos
    .filter((o) => /^compra nacional$/i.test(o.gasto.descripcion))
    .forEach((o) => {
      borrar.add(o.gasto.id);
      plantados.push({
        error: 'comercio sin nombre',
        donde: donde(o),
        espera: 'sospechoso',
        alerta: 'comercio_sin_nombre',
      });
    });

  return {
    gastos: [
      ...todos.map((o) => o.gasto).filter((g) => !borrar.has(g.id)),
      ...extra,
    ],
    plantados,
  };
}
