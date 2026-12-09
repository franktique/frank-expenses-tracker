import {
  fechaDeTexto,
  mesDePago,
  montoColombiano,
  montoIngles,
} from '../formato';
import { LecturaError, leerExtracto } from '../lectores';
import { agruparRenglones, type Celda, type Pagina } from '../texto';
import { similitud } from '../similitud';
import { categoriaDePago, tarjetasDe } from '../vinculos';

/** "y | x:texto | x:texto" por renglón, como sale del PDF. */
const pagina = (texto: string): Pagina =>
  agruparRenglones(
    texto
      .trim()
      .split('\n')
      .flatMap((r): Celda[] => {
        const [y, ...celdas] = r.split('|').map((x) => x.trim());
        return celdas.map((c) => {
          const i = c.indexOf(':');
          return { x: +c.slice(0, i), y: +y, texto: c.slice(i + 1) };
        });
      })
  );

const PORTADA_NU = (minimo: string) => `
620 | 100:Persona Prueba | 292:Tus tarjetas
584 | 292:• • • • 1111 | 385:• • • • 2222
530 | 191:09 DIC 2026 | 294:19 NOV 2026 | 405:20 OCT 2026 - 18 NOV
456 | 302:Deuda a pagar este mes | 465:$60.000,00
437 | 302:Intereses | 467:+ $500,00
381 | 302:Cargos por conversión | 472:+ $0,00
319 | 302:PAGO MÍNIMO | 466:${minimo}
299 | 302:Deuda restante | 459:+ $90.000,00
100 | 108:Nu Financiera`;
const MOVS_NU = `
694 | 97:10 NOV | 136:Panadería | 191:$50.000,00 | 238:1 de 1 | 275:$50.000,00 | 324:2.07% | 351:$0,00 | 403:$50.000,00 | 467:$0,00
685 | 97:2026 | 136:Aurora
658 | 97:10 SEP | 136:Librería Faro | 191:$100.000,00 | 238:3 de 10 | 275:$10.000,00 | 324:2.07% | 351:$500,00 | 403:$10.500,00 | 467:$70.000,00
649 | 97:2026
622 | 97:09 NOV | 136:Pago | 191:$30.000,00 | 403:$0,00 | 467:$0,00
613 | 97:2026`;

describe('lector de Nu', () => {
  it('lee los movimientos y suma el pago mínimo', () => {
    const e = leerExtracto([pagina(PORTADA_NU('$60.500,00')), pagina(MOVS_NU)]);
    expect(e.numeros).toEqual(['1111', '2222']);
    expect(
      e.lineas.map((l) => [l.descripcion, l.fecha, l.cuota, l.capital])
    ).toEqual([
      ['Panadería Aurora', '2026-11-10', 1, 50_000],
      ['Librería Faro', '2026-09-10', 3, 10_000],
      ['Pago a la tarjeta', '2026-11-09', null, 0],
    ]);
    expect(e.controles.every((c) => c.cuadra)).toBe(true);
  });

  it('dice cuándo no suma', () => {
    const e = leerExtracto([pagina(PORTADA_NU('$99.000,00')), pagina(MOVS_NU)]);
    expect(e.controles.find((c) => c.nombre === 'Pago mínimo')?.cuadra).toBe(
      false
    );
  });
});

const FALABELLA = (minimo = '$ 96.500,00') => [
  pagina(`
700 | 50:Tarjeta de Crédito CMR
690 | 50:Persona Prueba | 320:Número de tu Tarjeta
680 | 320:4000 12** **** 3333
670 | 320:09 dic. 2026 | 420:20 oct. 2026 al 19 nov. 2026
660 | 50:Tu pago mínimo es: | 200:${minimo} | 320:Tu pago total es: | 450:$ 250.000,00
640 | 50:+Deuda a pagar este mes: | 250:$ 60.000,00
630 | 50:+Avances: | 250:$ 20.000,00
620 | 50:+Intereses corrientes: | 250:$ 8.000,00
610 | 50:+Intereses mora: | 250:$ 500,00
600 | 50:+Seguro de vida deudor: | 250:$ 3.000,00
590 | 50:+Cuota de manejo: | 250:$ 5.000,00`),
  pagina(`
700 | 50:Detalle de tus movimientos
680 | 50:10/11/2026 | 120:Panadería Aurora | 300:$ 50.000,00 | 380:1 de 1 | 420:$ 50.000,00 | 480:$ 0,00 | 540:25,50%
670 | 50:05/09/2026 | 120:Librería Faro | 300:$ 100.000,00 | 380:3 de 10 | 420:$ 10.000,00 | 480:$ 70.000,00 | 540:25,50%
660 | 50:01/11/2026 | 120:Avance en efectivo | 300:$ 40.000,00 | 380:1 de 2 | 420:$ 20.000,00 | 480:$ 20.000,00 | 540:25,50%
650 | 50:02/11/2026 | 120:Pago recibido | 300:-$ 30.000,00
640 | 50:19/11/2026 | 120:Cobro seguro vida deudor | 420:$ 3.000,00
630 | 50:19/11/2026 | 120:Cobro cuota manejo | 420:$ 5.000,00`),
  pagina(`
700 | 50:Información importante
680 | 50:10/11/2026 | 120:Ejemplo que no es un cobro | 420:$ 9.000,00`),
];

describe('lector de Falabella', () => {
  it('lee los movimientos y saca los intereses del resumen', () => {
    const e = leerExtracto(FALABELLA());
    expect(e).toMatchObject({
      banco: 'falabella',
      titular: 'Persona Prueba',
      ultimos4: '3333',
      desde: '2026-10-20',
      corte: '2026-11-19',
      vence: '2026-12-09',
      pagoMinimo: 96_500,
      pagoTotal: 250_000,
    });
    expect(
      e.lineas.map((l) => [
        l.tipo,
        l.cargo ?? null,
        l.fecha,
        l.valor,
        l.cuota,
        l.cuotas,
        l.capital,
        l.saldo,
        l.tasa,
      ])
    ).toEqual([
      ['compra', null, '2026-11-10', 50_000, 1, 1, 50_000, 0, 25.5],
      ['compra', null, '2026-09-05', 100_000, 3, 10, 10_000, 70_000, 25.5],
      ['avance', null, '2026-11-01', 40_000, 1, 2, 20_000, 20_000, 25.5],
      ['pago', null, '2026-11-02', 30_000, null, null, 0, 0, null],
      ['cargo', 'seguro', '2026-11-19', 3_000, null, null, 3_000, 0, null],
      [
        'cargo',
        'cuota_manejo',
        '2026-11-19',
        5_000,
        null,
        null,
        5_000,
        0,
        null,
      ],
      ['cargo', 'interes', '2026-11-19', 8_000, null, null, 8_000, 0, null],
      ['mora', 'interes_mora', '2026-11-19', 500, null, null, 500, 0, null],
    ]);
    expect(e.controles.map((c) => c.cuadra)).toEqual([true, true, true]);
  });

  it('dice cuándo no suma: $10 es redondeo, $11 no', () => {
    const minimo = (t: string) =>
      leerExtracto(FALABELLA(t)).controles.find(
        (c) => c.nombre === 'Pago mínimo'
      )?.cuadra;
    expect(minimo('$ 96.510,00')).toBe(true);
    expect(minimo('$ 96.511,00')).toBe(false);
    expect(minimo('$ 96.489,00')).toBe(false);
  });
});

const DAVIVIENDA = (vence: string) => [
  pagina(`
700 | 50:Banco Davivienda
690 | 50:Detalle pago mínimo
680 | 50:Fecha límite de pago
670 | 50:${vence}
660 | 50:Información de tarjeta
650 | 50:4000 **** **** 4444
640 | 50:20/OCT/2026 - 19/NOV/2026
630 | 50:Persona Prueba
620 | 50:Bloqueada
610 | 50:Saldo en mora | 250:$15,000 | 350:Saldo mes anterior | 450:$44,000
600 | 50:+Cuota compras del mes | 250:$50,000
590 | 50:+Cuota compras anteriores | 250:$10,000
580 | 50:+Intereses corrientes del mes | 250:$2,000
570 | 50:+Intereses de mora | 250:$300
560 | 50:+Cuota de manejo | 250:$5,000
550 | 50:+Otros cargos | 250:$1,000
540 | 50:Pago mínimo | 250:$83,300
530 | 350:Pago total | 450:$200,000`),
  pagina(`
700 | 50:10Nov2026 | 120:PANADERIA AURORA | 250:$50,000 | 300:1 de 1 | 330:$0 | 360:$50,000 | 400:$0 | 450:0001 | 480:0002 | 520:24.5
690 | 50:05Sep2026 | 120:LIBRERIA FARO | 250:$100,000 | 300:3 de 10 | 330:$2,000 | 360:$10,000 | 400:$70,000 | 450:0001 | 480:0002 | 520:24.5
680 | 50:19Nov2026 | 120:INTERESES CORRIENTES | 250:$2,000 | 300:1 de 1 | 330:$0 | 360:$2,000 | 400:$0 | 450:0001 | 480:0002 | 520:0
670 | 50:19Nov2026 | 120:INTERESES DE MORA | 250:$300 | 300:1 de 1 | 330:$0 | 360:$300 | 400:$0 | 450:0001 | 480:0002 | 520:0
660 | 50:02Nov2026 | 120:ABONO SUCURSAL | 250:$30,000 | 300:0 de 0 | 330:$0 | 360:$0 | 400:$0 | 450:0001 | 480:0002 | 520:0
650 | 50:03Nov2026 | 120:TIENDA QUE DEVUELVE | 240:- | 250:$7,000 | 300:1 de 1 | 330:$0 | 360:$0 | 400:$0 | 450:0001 | 480:0002 | 520:0
640 | 50:19Nov2026 | 120:CUOTA DE MANEJO | 250:00000001 | 300:$5,000
630 | 50:19Nov2026 | 120:SEGURO | 250:00000002 | 300:$1,000`),
];

describe('lector de Davivienda', () => {
  it('lee los movimientos sin contar dos veces el interés', () => {
    const e = leerExtracto(DAVIVIENDA('INMEDIATO'));
    expect(e).toMatchObject({
      banco: 'davivienda',
      titular: 'Persona Prueba',
      ultimos4: '4444',
      desde: '2026-10-20',
      corte: '2026-11-19',
      vence: null,
      estado: 'Bloqueada',
      pagoMinimo: 83_300,
      pagoTotal: 200_000,
    });
    expect(
      e.lineas.map((l) => [
        l.tipo,
        l.cargo ?? null,
        l.fecha,
        l.valor,
        l.cuota,
        l.cuotas,
        l.capital,
        l.saldo,
      ])
    ).toEqual([
      ['compra', null, '2026-11-10', 50_000, 1, 1, 50_000, 0],
      ['compra', null, '2026-09-05', 100_000, 3, 10, 10_000, 70_000],
      ['cargo', 'interes', '2026-11-19', 2_000, null, null, 2_000, 0],
      ['mora', 'interes_mora', '2026-11-19', 300, null, null, 300, 0],
      ['pago', null, '2026-11-02', 30_000, null, null, 0, 0],
      ['pago', null, '2026-11-03', 7_000, null, null, 0, 0],
      ['cargo', 'cuota_manejo', '2026-11-19', 5_000, null, null, 5_000, 0],
      ['cargo', 'seguro', '2026-11-19', 1_000, null, null, 1_000, 0],
      ['mora', 'saldo_mora', '2026-10-20', 15_000, null, null, 15_000, 0],
    ]);
    expect(e.lineas[1]).toMatchObject({ interesInformado: 2_000, tasa: 24.5 });
    expect(e.controles.map((c) => c.cuadra)).toEqual([true, true, true]);
  });

  it('lee la fecha límite cuando la hay', () => {
    expect(leerExtracto(DAVIVIENDA('09/DIC/2026')).vence).toBe('2026-12-09');
  });
});

describe('lo que no se puede leer', () => {
  it('rechaza un PDF sin texto y un banco desconocido', () => {
    expect(() => leerExtracto([pagina('700 | 10:hola')])).toThrow(LecturaError);
    expect(() =>
      leerExtracto([pagina(`700 | 10:${'Banco Inventado '.repeat(10)}`)])
    ).toThrow(/No reconozco/);
  });

  it.each(['abc', '', '1,2,3', '$12.34.5'])('"%s" no es un monto', (t) => {
    expect(() => montoColombiano(t)).toThrow();
  });
});

it('lee montos y fechas de cada banco', () => {
  expect(montoColombiano('$1.234.567,89')).toBe(1_234_567.89);
  expect(montoColombiano('-$123.456,00')).toBe(-123_456);
  expect(montoIngles('$1,234,567')).toBe(1_234_567);
  expect(
    [
      '18 NOV 2026',
      '05 dic. 2026',
      '28Nov2026',
      '29/Oct/2026',
      '20/10/2026',
    ].map(fechaDeTexto)
  ).toEqual([
    '2026-11-18',
    '2026-12-05',
    '2026-11-28',
    '2026-10-29',
    '2026-10-20',
  ]);
  expect(() => fechaDeTexto('31/02/2026')).toThrow();
});

it('el mes de pago sale del vencimiento, o del corte si es inmediato', () => {
  expect(mesDePago('2027-01-05', '2026-12-19')).toEqual({ mes: 0, anio: 2027 });
  expect(mesDePago(null, '2026-12-28')).toEqual({ mes: 0, anio: 2027 });
});

it('compara comercios sin dejarse llevar por palabras comunes', () => {
  expect(similitud('Tiendas Aurora', 'aurora mercado')).toBeGreaterThanOrEqual(
    0.5
  );
  expect(similitud('Tiendas Aurora', 'Tienda Boreal')).toBe(0);
});

describe('a qué tarjeta y categoría corresponde', () => {
  const e = { banco: 'nu' as const, numeros: ['1111'], titular: 'Ana Prueba' };
  it('usa los últimos 4 dígitos', () => {
    const t = [
      { id: 'a', banco: 'Nu', ultimos4: '1111', activa: true },
      { id: 'b', banco: 'Nu', ultimos4: '3333', activa: true },
    ];
    expect(tarjetasDe(e, t).map((x) => x.id)).toEqual(['a']);
  });
  it('no adivina la categoría cuando hay empate', () => {
    expect(
      categoriaDePago(e, [
        { id: '1', name: 'Tarjeta Nu' },
        { id: '2', name: 'Tarjeta Nu 2' },
      ])
    ).toBeNull();
    expect(
      categoriaDePago(e, [
        { id: '1', name: 'Nu Ana' },
        { id: '2', name: 'Nu Luis' },
      ])
    ).toBe('1');
    expect(categoriaDePago(e, [{ id: '1', name: 'Numismática' }])).toBeNull();
  });
});
