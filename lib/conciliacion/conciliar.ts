import type {
  DecisionGuardada,
  DecisionTipo,
  ExtractoGuardado,
  GastoRegistrado,
  GastoSobrante,
  LineaConciliada,
  LineaExtracto,
  ResultadoConciliacion,
  Veredicto,
} from '@/types/conciliacion';
import { alertasDeLinea, casiElMismoDia, textoDobleCobro } from './alertas';
import { asignar, type Arista } from './asignacion';
import { aPagar } from './lectores/comun';
import { diasEntre, fechaCorta, formatoPesos, sumarDias } from './formato';
import { palabras, similitud } from './similitud';

export interface EntradaConciliacion {
  extractos: ExtractoGuardado[];
  gastos: GastoRegistrado[];
  /** Fecha del gasto con tarjeta más antiguo de la app. */
  historialDesde: string | null;
  decisiones: { extractoId: string; key: string; decision: DecisionGuardada }[];
}

interface Cobro {
  id: string;
  extracto: ExtractoGuardado;
  linea: LineaExtracto;
}

type Respaldo = {
  gastos: GastoRegistrado[];
  veredicto: 'cuadra' | 'tarjeta_equivocada' | 'monto_distinto';
  soloPorValor?: boolean;
};

const esCobro = (l: LineaExtracto) =>
  l.tipo === 'compra' || l.tipo === 'avance';
const nombreDe = (g: GastoRegistrado) => `${g.descripcion} ${g.tienda ?? ''}`;
const deTarjeta = (g: GastoRegistrado, e: ExtractoGuardado) =>
  g.metodo === 'credit' &&
  g.creditCardId !== null &&
  e.tarjetaIds.includes(g.creditCardId);

/** Mismo valor, aceptando el redondeo de quien registra a mano. */
export function mismoMonto(
  valor: number,
  monto: number,
  enDolares = false
): boolean {
  const dif = Math.abs(valor - monto);
  if (enDolares) return dif <= valor * 0.06;
  return dif <= Math.max(50, Math.min(1000, valor * 0.005));
}

type Peso = (c: Cobro, g: GastoRegistrado) => number | null;

/** Dónde se guarda lo que el dueño dijo de un cobro y un gasto. */
export const llavePareja = (lineaKey: string, gastoId: string) =>
  `pareja|${gastoId}|${lineaKey}`;

const mismoNombre = (c: Cobro, g: GastoRegistrado) =>
  similitud(c.linea.descripcion, nombreDe(g)) >= 0.5;

/** Mismo comercio, mismo valor y fecha cercana. */
const conNombre =
  (dias: number, sirve: (c: Cobro, g: GastoRegistrado) => boolean): Peso =>
  (c, g) =>
    sirve(c, g) &&
    mismoNombre(c, g) &&
    mismoMonto(c.linea.valor, g.monto, c.linea.comision > 0)
      ? puntaje(c, g, dias)
      : null;

/** Otro nombre: exige el valor casi exacto y menos días. */
const sinNombre =
  (dias: number, sirve: (c: Cobro, g: GastoRegistrado) => boolean): Peso =>
  (c, g) =>
    sirve(c, g) && Math.abs(c.linea.valor - g.monto) <= 50
      ? puntaje(c, g, dias)
      : null;

const enSuTarjeta = (c: Cobro, g: GastoRegistrado) => deTarjeta(g, c.extracto);
const enOtra = (c: Cobro, g: GastoRegistrado) =>
  g.metodo === 'credit' && !deTarjeta(g, c.extracto);
const sinCredito = (_: Cobro, g: GastoRegistrado) => g.metodo !== 'credit';

/** Misma tarjeta, registrado por el valor de la cuota. */
const PESO_CUOTA: Peso = (c, g) => {
  const { linea, extracto } = c;
  if (!deTarjeta(g, extracto) || (linea.cuotas ?? 1) <= 1) return null;
  if (
    !mismoMonto(aPagar(linea), g.monto) &&
    !mismoMonto(linea.capital, g.monto)
  )
    return null;
  if (!mismoNombre(c, g) || g.fecha < extracto.desde) return null;
  if (g.fecha > sumarDias(extracto.corte, 20)) return null;
  return 100 + similitud(linea.descripcion, nombreDe(g));
};

const PESO_OTRO_MONTO: Peso = (c, g) => {
  if (!deTarjeta(g, c.extracto)) return null;
  const s = similitud(c.linea.descripcion, nombreDe(g));
  const dif = Math.abs(c.linea.valor - g.monto) / c.linea.valor;
  if (s < 0.5 || dif > 0.35) return null;
  if (Math.abs(diasEntre(c.linea.fecha, g.fecha)) > 2) return null;
  return 100 - dif * 100 + s * 10;
};

/** Más alto = mejor pareja. null = están a más de `ventana` días. */
function puntaje(c: Cobro, g: GastoRegistrado, ventana: number): number | null {
  const dias = Math.abs(diasEntre(c.linea.fecha, g.fecha));
  if (dias > ventana) return null;
  const s = similitud(c.linea.descripcion, nombreDe(g));
  const dif = Math.abs(c.linea.valor - g.monto) / c.linea.valor;
  const sinTarjeta = g.metodo === 'credit' && g.creditCardId === null ? 10 : 0;
  return 1000 - dias * 10 + s * 20 - dif * 50 + sinTarjeta;
}

export function conciliar(entrada: EntradaConciliacion): ResultadoConciliacion {
  const extractos = [...entrada.extractos]
    .filter((e) => e.creditCardId !== null)
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  const gastos = [...entrada.gastos].sort((a, b) =>
    a.fecha === b.fecha ? (a.id < b.id ? -1 : 1) : a.fecha < b.fecha ? -1 : 1
  );
  const decisiones = new Map<string, DecisionTipo>();
  const confirmadas = new Set<string>();
  const rechazadas = new Set<string>();
  for (const { extractoId, key, decision } of entrada.decisiones) {
    const id = `${extractoId}#${key}`;
    if (decision === 'es_este') confirmadas.add(id);
    else if (decision === 'no_es_este') rechazadas.add(id);
    else decisiones.set(id, decision);
  }

  const cobros: Cobro[] = extractos.flatMap((extracto) =>
    extracto.lineas
      .filter(esCobro)
      .map((linea) => ({ id: `${extracto.id}#${linea.key}`, extracto, linea }))
  );
  const respaldo = new Map<string, Respaldo>();
  const usados = new Set<string>();
  // Lo que va a una categoría de pago de tarjeta es el pago, no una compra.
  const categoriasPago = new Set(extractos.map((e) => e.categoriaPagoId));
  const compras = gastos.filter((g) => !categoriasPago.has(g.categoriaId));
  const porId = new Map(compras.map((g) => [g.id, g]));

  const pareja = (c: Cobro, g: GastoRegistrado) =>
    `${c.extracto.id}#${llavePareja(c.linea.key, g.id)}`;
  const rechazada = (c: Cobro, g: GastoRegistrado) =>
    rechazadas.has(pareja(c, g));

  const emparejar = (
    peso: Peso,
    veredicto: Respaldo['veredicto'],
    soloPorValor = false
  ) => {
    const aristas: Arista[] = [];
    for (const c of cobros) {
      if (respaldo.has(c.id)) continue;
      for (const g of compras) {
        if (usados.has(g.id) || rechazada(c, g)) continue;
        const p = peso(c, g);
        // Entre dos cobros iguales, el gasto bueno va al que falta por decidir
        // y el problema se queda en el que ya se decidió.
        const ya = decisiones.has(c.id) ? (veredicto === 'cuadra' ? 1 : -1) : 0;
        if (p !== null)
          aristas.push({ linea: c.id, gasto: g.id, peso: p - ya });
      }
    }
    asignar(aristas).forEach((gastoId, cobroId) => {
      respaldo.set(cobroId, {
        gastos: [porId.get(gastoId)!],
        veredicto,
        soloPorValor,
      });
      usados.add(gastoId);
    });
  };

  // De lo más firme a lo más débil: el nombre manda sobre la tarjeta, y un
  // gasto que ya respalda su cobro no queda disponible para uno dudoso.
  const confirmada =
    (sirve: typeof enSuTarjeta): Peso =>
    (c, g) =>
      confirmadas.has(pareja(c, g)) && sirve(c, g) ? 1 : null;
  emparejar(confirmada(enSuTarjeta), 'cuadra');
  emparejar(
    confirmada((c, g) => !enSuTarjeta(c, g)),
    'tarjeta_equivocada'
  );
  emparejar(conNombre(7, enSuTarjeta), 'cuadra');
  emparejar(PESO_CUOTA, 'cuadra');
  partidos(cobros, compras, respaldo, usados, rechazada);
  emparejar(conNombre(7, enOtra), 'tarjeta_equivocada');
  emparejar(conNombre(3, sinCredito), 'tarjeta_equivocada');
  emparejar(sinNombre(3, enSuTarjeta), 'cuadra', true);
  emparejar(sinNombre(2, enOtra), 'tarjeta_equivocada', true);
  emparejar(PESO_OTRO_MONTO, 'monto_distinto');

  const pagosUsados = new Set<string>();
  const lineas: LineaConciliada[] = [];
  for (const extracto of extractos) {
    for (const linea of extracto.lineas) {
      const id = `${extracto.id}#${linea.key}`;
      lineas.push(
        veredictoDe(
          { id, extracto, linea },
          respaldo,
          cobros,
          gastos,
          pagosUsados,
          entrada.historialDesde,
          decisiones.get(id) ?? null
        )
      );
    }
  }

  // Antes de decir que un cobro falta: ¿hay un gasto suelto del mismo valor?
  const porHallar = new Map(
    lineas
      .filter(
        (l) =>
          !l.decision &&
          !l.gastos.length &&
          (l.veredicto === 'no_registrado' || l.veredicto === 'sospechoso')
      )
      .map((l) => [`${l.extractoId}#${l.linea.key}`, l])
  );
  const posibles: Arista[] = [];
  for (const c of cobros) {
    if (!porHallar.has(c.id)) continue;
    for (const g of compras) {
      if (usados.has(g.id) || rechazada(c, g)) continue;
      if (!mismoMonto(c.linea.valor, g.monto, c.linea.comision > 0)) continue;
      const p = puntaje(c, g, 7);
      if (p !== null) posibles.push({ linea: c.id, gasto: g.id, peso: p });
    }
  }
  const propuestos = new Set(usados);
  asignar(posibles).forEach((gastoId, cobroId) => {
    porHallar.get(cobroId)!.candidato = porId.get(gastoId)!;
    propuestos.add(gastoId);
  });
  return {
    lineas,
    sobrantes: sobrantesDe(
      extractos,
      compras,
      usados,
      propuestos,
      porId,
      decisiones
    ),
  };
}

/**
 * Una compra repartida en varios gastos (mercado en dos categorías) o varias
 * compras del mismo comercio registradas juntas.
 */
function partidos(
  cobros: Cobro[],
  gastos: GastoRegistrado[],
  respaldo: Map<string, Respaldo>,
  usados: Set<string>,
  rechazada: (c: Cobro, g: GastoRegistrado) => boolean
): void {
  const TOLERANCIA = 100;
  for (const c of cobros) {
    if (respaldo.has(c.id)) continue;
    const libres = gastos.filter(
      (g) =>
        !usados.has(g.id) &&
        !rechazada(c, g) &&
        deTarjeta(g, c.extracto) &&
        g.monto < c.linea.valor &&
        Math.abs(diasEntre(c.linea.fecha, g.fecha)) <= 2
    );
    const grupo = combinacion(
      libres,
      (g) => g.monto,
      c.linea.valor,
      TOLERANCIA
    );
    // Al menos uno tiene que nombrar el comercio: sumar lo mismo no basta.
    if (grupo?.some((g) => mismoNombre(c, g))) {
      respaldo.set(c.id, { gastos: grupo, veredicto: 'cuadra' });
      grupo.forEach((g) => usados.add(g.id));
    }
  }
  for (const g of gastos) {
    if (usados.has(g.id)) continue;
    const libres = cobros.filter(
      (c) =>
        !respaldo.has(c.id) &&
        !rechazada(c, g) &&
        deTarjeta(g, c.extracto) &&
        mismoNombre(c, g) &&
        c.linea.valor < g.monto &&
        Math.abs(diasEntre(c.linea.fecha, g.fecha)) <= 2
    );
    const grupo = combinacion(
      libres,
      (c) => c.linea.valor,
      g.monto,
      TOLERANCIA
    );
    if (
      grupo &&
      new Set(grupo.map((c) => palabras(c.linea.descripcion).join(' ')))
        .size === 1
    ) {
      grupo.forEach((c) =>
        respaldo.set(c.id, { gastos: [g], veredicto: 'cuadra' })
      );
      usados.add(g.id);
    }
  }
}

/** El grupo más pequeño (2 a 4) que suma el total; null si no hay. */
function combinacion<T>(
  items: T[],
  valor: (x: T) => number,
  total: number,
  tolerancia: number
): T[] | null {
  const xs = items.slice(0, 12);
  for (let tam = 2; tam <= Math.min(4, xs.length); tam++) {
    const hallar = (
      desde: number,
      faltan: number,
      resta: number
    ): T[] | null => {
      if (faltan === 0) return Math.abs(resta) <= tolerancia ? [] : null;
      for (let i = desde; i <= xs.length - faltan; i++) {
        const v = valor(xs[i]);
        if (v > resta + tolerancia) continue;
        const r = hallar(i + 1, faltan - 1, resta - v);
        if (r) return [xs[i], ...r];
      }
      return null;
    };
    const r = hallar(0, tam, total);
    if (r) return r;
  }
  return null;
}

function veredictoDe(
  c: Cobro,
  respaldo: Map<string, Respaldo>,
  cobros: Cobro[],
  gastos: GastoRegistrado[],
  pagosUsados: Set<string>,
  historialDesde: string | null,
  decision: DecisionTipo | null
): LineaConciliada {
  const { extracto, linea } = c;
  const alertas = alertasDeLinea(linea, extracto);
  const r = respaldo.get(c.id);
  const base = {
    extractoId: extracto.id,
    linea,
    aPagar: aPagar(linea),
    gastos: r?.gastos ?? [],
    candidato: null,
    soloPorValor: r?.soloPorValor ?? false,
    alertas,
    decision,
  };

  if (linea.tipo === 'pago') {
    const registro =
      extracto.categoriaPagoId &&
      gastos.find(
        (g) =>
          g.categoriaId === extracto.categoriaPagoId &&
          !pagosUsados.has(g.id) &&
          mismoMonto(linea.valor, g.monto) &&
          Math.abs(diasEntre(linea.fecha, g.fecha)) <= 7
      );
    if (registro) {
      pagosUsados.add(registro.id);
      return { ...base, veredicto: 'pago', gastos: [registro] };
    }
    if (extracto.categoriaPagoId) {
      alertas.push({
        tipo: 'pago_sin_registrar',
        grave: false,
        texto:
          'El banco te abonó este valor y no tienes un pago igual registrado.',
      });
    }
    return { ...base, veredicto: 'pago' };
  }
  if (!esCobro(linea)) {
    if (linea.cargo === 'saldo_mora' && extracto.categoriaPagoId) {
      const pagado = gastos.filter(
        (g) =>
          g.categoriaId === extracto.categoriaPagoId &&
          g.fecha >= extracto.desde &&
          g.fecha <= extracto.corte
      );
      const total = pagado.reduce((s, g) => s + g.monto, 0);
      if (total > 0 && alertas[0]) {
        alertas[0].texto = `Registraste ${formatoPesos(total)} de pago el ${fechaCorta(pagado[0].fecha)}, y el banco dice que no recibió. Pide que lo apliquen.`;
      }
      return { ...base, veredicto: 'cargo_banco', gastos: pagado };
    }
    return { ...base, veredicto: 'cargo_banco' };
  }

  // Doble cobro: mismo comercio y valor, casi el mismo día, en cualquier tarjeta.
  if (!r && (linea.cuota ?? 1) <= 1) {
    const nombre = palabras(linea.descripcion).join(' ') || linea.descripcion;
    const iguales = cobros.filter(
      (x) =>
        x.linea.valor === linea.valor &&
        (x.linea.cuota ?? 1) <= 1 &&
        (palabras(x.linea.descripcion).join(' ') || x.linea.descripcion) ===
          nombre &&
        casiElMismoDia(x.linea.fecha, linea.fecha)
    );
    if (iguales.length > 1) {
      alertas.unshift({
        tipo: 'doble_cobro',
        grave: true,
        texto: textoDobleCobro(
          iguales.map((x) => x.linea.fecha),
          iguales.filter((x) => respaldo.has(x.id)).length
        ),
      });
    }
  }

  const raro = alertas.some(
    (a) => a.tipo === 'interes_alto' || a.tipo === 'cuota_desfasada'
  );
  let veredicto: Veredicto;
  if (r && !(raro && r.veredicto === 'cuadra')) veredicto = r.veredicto;
  else if (raro || alertas.some((a) => a.grave)) veredicto = 'sospechoso';
  else if (historialDesde === null || linea.fecha < historialDesde)
    veredicto = 'sin_historial';
  else veredicto = 'no_registrado';
  return { ...base, veredicto };
}

/** Gastos puestos en una tarjeta que su extracto no cobra. */
function sobrantesDe(
  extractos: ExtractoGuardado[],
  gastos: GastoRegistrado[],
  usados: Set<string>,
  propuestos: Set<string>,
  porId: Map<string, GastoRegistrado>,
  decisiones: Map<string, DecisionTipo>
): GastoSobrante[] {
  const casados = [...usados].map((id) => porId.get(id)!).filter(Boolean);
  const vistos = new Set<string>();
  const sobrantes: GastoSobrante[] = [];
  for (const e of extractos) {
    for (const g of gastos) {
      if (propuestos.has(g.id) || vistos.has(g.id) || !deTarjeta(g, e))
        continue;
      if (g.fecha < e.desde || g.fecha > e.corte) continue;
      vistos.add(g.id);
      const gemelo =
        casados.find(
          (x) =>
            x.monto === g.monto &&
            similitud(nombreDe(x), nombreDe(g)) >= 0.5 &&
            Math.abs(diasEntre(x.fecha, g.fecha)) <= 3
        ) ?? null;
      const key = `gasto|${g.id}`;
      sobrantes.push({
        extractoId: e.id,
        gasto: g,
        gemelo,
        tipo: gemelo ? 'duplicado_app' : 'no_cobrado',
        key,
        decision: decisiones.get(`${e.id}#${key}`) ?? null,
      });
    }
  }
  return sobrantes;
}

const POR_ACLARAR: Veredicto[] = [
  'tarjeta_equivocada',
  'monto_distinto',
  'no_registrado',
  'sospechoso',
];

/** Lo que espera una acción del dueño. */
export function pendiente(l: LineaConciliada): boolean {
  if (l.decision) return false;
  return POR_ACLARAR.includes(l.veredicto) || l.linea.tipo === 'mora';
}

export const pendienteSobrante = (s: GastoSobrante) => s.decision === null;
