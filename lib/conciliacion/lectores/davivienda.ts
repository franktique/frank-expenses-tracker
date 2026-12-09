import { fechaDeTexto, montoIngles } from '../formato';
import type { CargoTipo, LineaExtracto } from '@/types/conciliacion';
import type { Pagina } from '../texto';
import {
  aPagar,
  conLlaves,
  control,
  exigir,
  sumar,
  textoDe,
  type Lector,
} from './comun';

type Cruda = Omit<LineaExtracto, 'key'>;

const M = '\\$\\s*([\\d,]+)';
const MOVIMIENTO = new RegExp(
  `^(\\d{2}[A-Za-z]{3}\\d{4}) (.+?) (-?)\\s*${M} (\\d+) de (\\d+) ${M} ${M} ${M} \\d+ \\d+ ([\\d.]+)$`
);
const OTRO_CARGO = new RegExp(`^(\\d{2}[A-Za-z]{3}\\d{4}) (.+?) \\d{8} ${M}$`);

function movimientos(paginas: Pagina[]): Cruda[] {
  const lineas: Cruda[] = [];
  for (const r of paginas.flat()) {
    const m = MOVIMIENTO.exec(r.texto);
    if (m) {
      const [, f, desc, menos, valor, n, de, interes, pagar, saldo, tasa] = m;
      const esInteres = /^INTERES/i.test(desc);
      const esMora = /MORA/i.test(desc);
      const base: Cruda = {
        tipo: 'compra',
        fecha: fechaDeTexto(f),
        descripcion: desc,
        valor: montoIngles(valor),
        cuota: +n,
        cuotas: +de,
        capital: montoIngles(pagar),
        interes: 0,
        interesInformado: montoIngles(interes),
        comision: 0,
        saldo: montoIngles(saldo),
        tasa: Number(tasa) || null,
      };
      if (esInteres) {
        lineas.push({
          ...base,
          tipo: esMora ? 'mora' : 'cargo',
          cargo: esMora ? 'interes_mora' : 'interes',
          descripcion: esMora ? 'Intereses de mora' : 'Intereses corrientes',
          cuota: null,
          cuotas: null,
          interesInformado: undefined,
        });
      } else if (
        menos ||
        (/^(ABONO|PAGO|DEVOLUCION)\b/i.test(desc) && +de === 0)
      ) {
        lineas.push({
          ...base,
          tipo: 'pago',
          capital: 0,
          cuota: null,
          cuotas: null,
        });
      } else {
        lineas.push({
          ...base,
          tipo: /^AVANCE|RETIRO/i.test(desc) ? 'avance' : 'compra',
        });
      }
      continue;
    }
    const o = OTRO_CARGO.exec(r.texto);
    if (o) {
      const valor = montoIngles(o[3]);
      const cargo: CargoTipo = /seguro/i.test(o[2])
        ? 'seguro'
        : /manejo/i.test(o[2])
          ? 'cuota_manejo'
          : 'otro';
      lineas.push({
        tipo: 'cargo',
        cargo,
        fecha: fechaDeTexto(o[1]),
        descripcion: o[2],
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
  return lineas;
}

export const lectorDavivienda: Lector = {
  reconoce: (paginas) =>
    /Banco Davivienda/.test(textoDe(paginas)) &&
    /Detalle pago mínimo/.test(textoDe(paginas)),
  leer: (paginas) => {
    const texto = textoDe([paginas[0]]);
    const rango = exigir(
      texto,
      /(\d{2}\/[A-Za-z]{3}\/\d{4}) - (\d{2}\/[A-Za-z]{3}\/\d{4})/,
      'el periodo de facturación'
    );
    const corte = fechaDeTexto(rango[2]);
    const numero = exigir(
      texto,
      /\d{4} \*{4} \*{4} (\d{4})/,
      'el número de la tarjeta'
    )[1];

    // Caja izquierda: "Saldo en mora $100,000 Saldo mes anterior $200,000".
    const izquierda = paginas[0]
      .map((r) =>
        r.celdas
          .filter((c) => c.x < 320)
          .map((c) => c.texto)
          .join(' ')
      )
      .join('\n');
    const caja = (etiqueta: string) => {
      const m = new RegExp(`^\\+?${etiqueta} ${M}$`, 'm').exec(izquierda);
      return m ? montoIngles(m[1]) : 0;
    };
    const pagoMinimo = montoIngles(
      exigir(
        izquierda,
        new RegExp(`^Pago mínimo ${M}$`, 'm'),
        'el pago mínimo'
      )[1]
    );
    const pagoTotal = montoIngles(
      exigir(texto, new RegExp(`Pago total ${M}`), 'el pago total')[1]
    );

    const titular = exigir(
      texto,
      /\d{2}\/[A-Za-z]{3}\/\d{4} - \d{2}\/[A-Za-z]{3}\/\d{4}\n(.+)/,
      'el titular'
    )[1];
    const venceTexto = /(\d{2}\/[A-Za-z]{3}\/\d{4})(?! -)(?!.*- )/.exec(
      texto
        .split('Información de tarjeta')[0]
        .split('Fecha límite de pago')[1] ?? ''
    );
    const estado = /\n(Bloqueada|Cancelada)\n/i.exec(texto)?.[1] ?? null;

    const crudas = movimientos(paginas);
    const mora = caja('Saldo en mora');
    if (mora > 0) {
      crudas.push({
        tipo: 'mora',
        cargo: 'saldo_mora',
        fecha: fechaDeTexto(rango[1]),
        descripcion: 'Saldo en mora del mes anterior',
        valor: mora,
        cuota: null,
        cuotas: null,
        capital: mora,
        interes: 0,
        comision: 0,
        saldo: 0,
        tasa: null,
      });
    }
    const lineas = conLlaves(crudas);
    const compras = lineas.filter(
      (l) => l.tipo === 'compra' || l.tipo === 'avance'
    );
    const cargos = lineas.filter(
      (l) => l.tipo === 'cargo' || l.tipo === 'mora'
    );

    return {
      banco: 'davivienda',
      titular,
      ultimos4: numero,
      numeros: [numero],
      desde: fechaDeTexto(rango[1]),
      corte,
      vence: venceTexto ? fechaDeTexto(venceTexto[1]) : null,
      pagoMinimo,
      pagoTotal,
      estado,
      lineas,
      controles: [
        control(
          'Compras y cuotas del mes',
          sumar(compras, (l) => l.capital),
          caja('Cuota compras del mes') +
            caja('Cuota compras anteriores') +
            caja('Cuota avances del mes') +
            caja('Cuota avances anteriores')
        ),
        control(
          'Intereses y cargos',
          sumar(cargos, (l) => l.capital),
          mora +
            caja('Cuota de manejo') +
            caja('Intereses corrientes del mes') +
            caja('Intereses de mora') +
            caja('Otros cargos')
        ),
        control('Pago mínimo', sumar(lineas, aPagar), pagoMinimo),
      ],
      seccionesAjenas: [],
    };
  },
};
