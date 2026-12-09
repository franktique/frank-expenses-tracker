import { fechaDeTexto, montoColombiano } from '../formato';
import type {
  CargoTipo,
  LineaExtracto,
  SeccionAjena,
} from '@/types/conciliacion';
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

type Cruda = Omit<LineaExtracto, 'key'>;

const COL_CUOTA_MES = 400;

function movimiento(r: Renglon): Cruda | null {
  const [f, d, ...celdas] = r.celdas;
  if (!f || !d || !/^\d{2}\/\d{2}\/\d{4}$/.test(f.texto)) return null;
  const fecha = fechaDeTexto(f.texto);
  const montos = celdas.filter((c) => c.texto.includes('$'));
  const base = {
    fecha,
    descripcion: d.texto,
    cuota: null,
    cuotas: null,
    interes: 0,
    comision: 0,
    saldo: 0,
    tasa: null,
  };
  if (!montos.length) throw new LecturaError(`Renglón sin valor: "${r.texto}"`);

  const enColumna = montos.find((c) => c.x < COL_CUOTA_MES);
  const primero = montoColombiano(montos[0].texto);

  // Abonos y devoluciones vienen en negativo en la columna del movimiento.
  if (primero < 0) {
    return { ...base, tipo: 'pago', valor: -primero, capital: 0 };
  }
  // Cargos del banco: sin columna "valor del movimiento".
  if (!enColumna) {
    const cargo: CargoTipo = /seguro/i.test(d.texto)
      ? 'seguro'
      : /manejo/i.test(d.texto)
        ? 'cuota_manejo'
        : 'otro';
    return { ...base, tipo: 'cargo', cargo, valor: primero, capital: primero };
  }
  const nm = /(\d+) de (\d+)/.exec(r.texto);
  if (!nm || montos.length < 3) {
    throw new LecturaError(`No entendí el renglón "${r.texto}"`);
  }
  const tasa = /(\d+,\d+)\s*%/.exec(r.texto);
  return {
    ...base,
    tipo: /avance/i.test(d.texto) ? 'avance' : 'compra',
    valor: primero,
    cuota: +nm[1],
    cuotas: +nm[2],
    capital: montoColombiano(montos[1].texto),
    saldo: montoColombiano(montos[2].texto),
    tasa: tasa ? Number(tasa[1].replace(',', '.')) : null,
  };
}

/** Renglones "+Etiqueta: $valor" de la caja izquierda (pago mínimo). */
function cajaMinimo(portada: Pagina): Map<string, number> {
  const caja = new Map<string, number>();
  for (const r of portada) {
    const izq = r.celdas.filter((c) => c.x < 310);
    const etiqueta = /^\+\s*(.+?):$/.exec(izq[0]?.texto ?? '');
    if (etiqueta && izq[1]) {
      caja.set(etiqueta[1].toLowerCase(), montoColombiano(izq[1].texto));
    }
  }
  return caja;
}

function seccionesAjenas(paginas: Pagina[]): SeccionAjena[] {
  const texto = textoDe(paginas);
  const secciones: SeccionAjena[] = [];
  if (/Extracto Crédito/i.test(texto)) {
    const celdas = paginas
      .filter((p) => p.some((r) => /Extracto Crédito/i.test(r.texto)))
      .flatMap((p) => p.flatMap((r) => r.celdas))
      .filter((c) => c.x < 310);
    const rotulo = celdas.find((c) => /^Tu pago es:/.test(c.texto));
    const valor = celdas.find(
      (c) => rotulo && c.texto.startsWith('$') && Math.abs(c.y - rotulo.y) < 5
    );
    const vence = /Paga antes del[\s\S]{0,60}?(\d{2} [a-z]{3}\.? \d{4})/i.exec(
      texto
    );
    secciones.push({
      tipo: 'credito',
      etiqueta: 'Crédito de consumo',
      valor: valor ? montoColombiano(valor.texto) : null,
      vence: vence ? intentarFecha(vence[1]) : null,
    });
  }
  if (/CUENTA DE AHORROS/.test(texto)) {
    secciones.push({
      tipo: 'ahorros',
      etiqueta: 'Cuenta de ahorros',
      valor: null,
      vence: null,
    });
  }
  return secciones;
}

function intentarFecha(t: string): string | null {
  try {
    return fechaDeTexto(t);
  } catch {
    return null;
  }
}

export const lectorFalabella: Lector = {
  reconoce: (paginas) => /Tarjeta de Crédito CMR/i.test(textoDe(paginas)),
  leer: (paginas) => {
    const portada = paginas[0];
    const texto = textoDe([portada]);
    const fechas = exigir(
      texto,
      /(\d{1,2} [a-z]{3}\.? \d{4}) al (\d{1,2} [a-z]{3}\.? \d{4})/i,
      'el período facturado'
    );
    const vence =
      /(\d{1,2} [a-z]{3}\.? \d{4})(?=\s+\d{1,2} [a-z]{3}\.? \d{4} al)/i.exec(
        texto
      ) ?? /^(\d{1,2} [a-z]{3}\.? \d{4})$/im.exec(texto);
    const numero = exigir(
      texto,
      /\d{4} \d{2}\*\* \*{4} (\d{4})/,
      'el número de la tarjeta'
    );
    const titular = exigir(
      texto,
      /^(.+?) Número de tu Tarjeta/m,
      'el titular'
    )[1];
    const totales = exigir(
      texto,
      /pago mínimo es:\s*\$\s*([\d.]+,\d{2}).*pago total es:\s*\$\s*([\d.]+,\d{2})/,
      'el pago mínimo'
    );
    const pagoMinimo = montoColombiano(totales[1]);
    const corte = fechaDeTexto(fechas[2]);

    const tabla = paginas.filter((p) =>
      p.some((r) => /Detalle de tus movimientos/.test(r.texto))
    );
    // Los movimientos pueden seguir en otra página antes de "Información importante".
    const desde = paginas.indexOf(tabla[0]);
    const hasta = paginas.findIndex((p) =>
      p.some((r) => /^Información importante$/.test(r.texto))
    );
    if (desde < 0) throw new LecturaError('No encontré los movimientos');
    const crudas = paginas
      .slice(desde, hasta > desde ? hasta : desde + 1)
      .flatMap((p) => p.map(movimiento))
      .filter((l): l is Cruda => l !== null);

    const caja = cajaMinimo(portada);
    const deCaja = (k: string) => caja.get(k) ?? 0;

    // El interés solo aparece en el resumen: se vuelve una línea propia.
    const soloResumen: [string, CargoTipo, LineaExtracto['tipo'], string][] = [
      ['intereses corrientes', 'interes', 'cargo', 'Intereses corrientes'],
      ['intereses mora', 'interes_mora', 'mora', 'Intereses de mora'],
      ['saldo en mora', 'saldo_mora', 'mora', 'Saldo en mora del mes anterior'],
    ];
    for (const [clave, cargo, tipo, descripcion] of soloResumen) {
      const valor = deCaja(clave);
      if (valor > 0) {
        crudas.push({
          tipo,
          cargo,
          fecha: corte,
          descripcion,
          valor,
          cuota: null,
          cuotas: null,
          capital: valor,
          interes: 0,
          comision: 0,
          saldo: 0,
          tasa: null,
        });
      }
    }

    const lineas = conLlaves(crudas);
    const compras = lineas.filter(
      (l) => l.tipo === 'compra' || l.tipo === 'avance'
    );
    const seguros = lineas.filter((l) => l.cargo === 'seguro');

    return {
      banco: 'falabella',
      titular,
      ultimos4: numero[1],
      numeros: [numero[1]],
      desde: fechaDeTexto(fechas[1]),
      corte,
      vence: vence ? fechaDeTexto(vence[1]) : null,
      pagoMinimo,
      pagoTotal: montoColombiano(totales[2]),
      estado: null,
      lineas,
      controles: [
        control(
          'Compras y cuotas del mes',
          sumar(compras, (l) => l.capital),
          deCaja('deuda a pagar este mes') + deCaja('avances')
        ),
        control(
          'Seguros',
          sumar(seguros, (l) => l.capital),
          deCaja('seguro de vida deudor')
        ),
        control('Pago mínimo', sumar(lineas, aPagar), pagoMinimo),
      ],
      seccionesAjenas: seccionesAjenas(paginas),
    };
  },
};
