import { fechaDeTexto, montoColombiano } from '../formato';
import type { LineaExtracto } from '@/types/conciliacion';
import type { Pagina, Renglon } from '../texto';
import {
  LecturaError,
  aPagar,
  conLlaves,
  control,
  exigir,
  sumar,
  textoDe,
  type Lector,
} from './comun';

// Columnas de la tabla de Nu (borde izquierdo, en puntos PDF).
const COL = { fecha: 97, desc: 136, valor: 191, cuotas: 238, mes: 275 };
const COL_INTERES = { tasa: 324, interes: 350, total: 403, saldo: 467 };
const PIE = 100;

const cerca = (x: number, col: number, margen = 12) =>
  Math.abs(x - col) < margen;

function celda(r: Renglon, col: number, margen?: number): string | null {
  return r.celdas.find((c) => cerca(c.x, col, margen))?.texto ?? null;
}

function monto(r: Renglon, col: number, que: string): number {
  const t = celda(r, col);
  if (t === null) {
    throw new LecturaError(`Falta ${que} en el renglón "${r.texto}"`);
  }
  return montoColombiano(t);
}

const INICIO = /^\d{2} [A-Z]{3}( \d{4})?$/;

type Cruda = Omit<LineaExtracto, 'key'>;

/** Un movimiento ocupa 1 a 5 renglones: el primero trae montos. */
function movimientos(pagina: Pagina): Cruda[] {
  const lineas: Cruda[] = [];
  const inicios: number[] = [];
  pagina.forEach((r, i) => {
    const c = r.celdas[0];
    if (cerca(c.x, COL.fecha, 6) && INICIO.test(c.texto) && r.y > PIE) {
      inicios.push(i);
    }
  });

  inicios.forEach((inicio, n) => {
    const r = pagina[inicio];
    const fin = inicios[n + 1] ?? pagina.length;
    // Los renglones de un mismo movimiento van a menos de 30 puntos.
    const resto = pagina
      .slice(inicio + 1, fin)
      .filter((x) => r.y - x.y < 30 && x.y > PIE);

    let fecha = r.celdas[0].texto;
    if (!/\d{4}$/.test(fecha)) {
      const anio = resto
        .map((x) => x.celdas[0])
        .find((c) => /^\d{4}$/.test(c.texto));
      if (!anio) throw new LecturaError(`Falta el año de "${r.texto}"`);
      fecha = `${fecha} ${anio.texto}`;
    }
    const descripcion = unirDescripcion([
      celda(r, COL.desc, 20) ?? '',
      ...resto.map((x) => celda(x, COL.desc, 20) ?? ''),
    ]);
    const valor = monto(r, COL.valor, 'el valor');

    if (/^Pago$/i.test(descripcion)) {
      lineas.push({
        tipo: 'pago',
        fecha: fechaDeTexto(fecha),
        descripcion: 'Pago a la tarjeta',
        valor,
        cuota: null,
        cuotas: null,
        capital: 0,
        interes: 0,
        comision: 0,
        saldo: 0,
        tasa: null,
      });
      return;
    }

    const cuotas = celda(r, COL.cuotas);
    const nm = cuotas ? /^(\d+) de (\d+)$/.exec(cuotas) : null;
    const tasa = celda(r, COL_INTERES.tasa)?.replace(/[%↓\s]/g, '');
    const comision = resto.some((x) => /cambio de moneda/i.test(x.texto))
      ? resto
          .map((x) => celda(x, COL_INTERES.total))
          .filter((t): t is string => t !== null)
          .map(montoColombiano)[0]
      : 0;
    if (comision === undefined) {
      throw new LecturaError(`Falta la comisión de "${descripcion}"`);
    }

    lineas.push({
      tipo: /retiro en efectivo|avance/i.test(descripcion)
        ? 'avance'
        : 'compra',
      fecha: fechaDeTexto(fecha),
      descripcion,
      valor,
      cuota: nm ? +nm[1] : 1,
      cuotas: nm ? +nm[2] : 1,
      capital: monto(r, COL.mes, 'el valor del mes'),
      interes: monto(r, COL_INTERES.interes, 'el interés'),
      comision,
      saldo: monto(r, COL_INTERES.saldo, 'el saldo'),
      tasa: tasa ? Number(tasa) : null,
      // Nu deja la columna Cuotas vacía en lo que ya se abonó antes del corte.
      prepagada: nm ? undefined : true,
    });
  });
  return lineas;
}

/** Nu corta palabras a 15 letras: "Merpago*Mercad" + "olibre". */
function unirDescripcion(partes: string[]): string {
  return partes
    .filter(Boolean)
    .reduce(
      (s, p) =>
        !s ? p : /^[a-z]/.test(p) && s.includes('*') ? s + p : `${s} ${p}`,
      ''
    );
}

/**
 * Valor del resumen. Nu imprime etiqueta y monto con 1-2 puntos de diferencia
 * de altura, a veces en otro orden: se empareja por cercanía, no por renglón.
 */
function resumen(portada: Pagina, etiqueta: string): number {
  const celdas = portada.flatMap((r) => r.celdas).filter((c) => c.x > 290);
  const rotulo = celdas.find((c) => c.texto === etiqueta);
  if (!rotulo)
    throw new LecturaError(`No encontré "${etiqueta}" en el resumen`);
  const valor = celdas.find(
    (c) => c.x > 400 && c.texto.includes('$') && Math.abs(c.y - rotulo.y) < 4
  );
  if (!valor) throw new LecturaError(`"${etiqueta}" no tiene valor`);
  return Math.abs(montoColombiano(valor.texto.replace('+', '')));
}

export const lectorNu: Lector = {
  reconoce: (paginas) => /Nu Financiera|Nu Colombia/.test(textoDe(paginas)),
  leer: (paginas) => {
    const portada = paginas[0];
    const texto = textoDe([portada]);

    const fechas = exigir(
      texto,
      /(\d{2} [A-Z]{3} \d{4}) (\d{2} [A-Z]{3} \d{4}) (\d{2} [A-Z]{3} \d{4}) -/,
      'las fechas'
    );
    const numeros = [...texto.matchAll(/(?:•\s*){4}(\d{4})/g)].map((m) => m[1]);
    if (!numeros.length)
      throw new LecturaError('No encontré el número de la tarjeta');
    const titular = exigir(
      texto,
      /^(.+?) (?:CC \d+ )?Tus tarjetas/m,
      'el titular'
    )[1];

    const lineas = conLlaves(paginas.slice(1).flatMap(movimientos));
    const compras = lineas.filter((l) => l.tipo !== 'pago');
    const vivas = compras.filter((l) => !l.prepagada);

    const deudaMes = resumen(portada, 'Deuda a pagar este mes');
    const intereses = resumen(portada, 'Intereses');
    const conversion = resumen(portada, 'Cargos por conversión');
    const pagoMinimo = resumen(portada, 'PAGO MÍNIMO');
    const restante = resumen(portada, 'Deuda restante');

    return {
      banco: 'nu',
      titular,
      ultimos4: numeros[0],
      numeros,
      desde: fechaDeTexto(fechas[3]),
      corte: fechaDeTexto(fechas[2]),
      vence: fechaDeTexto(fechas[1]),
      pagoMinimo,
      pagoTotal: pagoMinimo + restante,
      estado: null,
      lineas,
      controles: [
        control(
          'Compras y cuotas del mes',
          sumar(compras, (l) => l.capital),
          deudaMes
        ),
        control(
          'Intereses',
          sumar(compras, (l) => l.interes),
          intereses
        ),
        control(
          'Cambio de moneda',
          sumar(compras, (l) => l.comision),
          conversion
        ),
        control('Pago mínimo', sumar(vivas, aPagar), pagoMinimo),
      ],
      seccionesAjenas: [],
    };
  },
};
