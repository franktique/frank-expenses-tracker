import {
  parseDate,
  paymentMonthOf,
  parseColombianAmount,
  parseEnglishAmount,
  toCents,
} from '../format';
import { ReadError, readStatement } from '../readers';
import { groupRows, type Cell, type Page } from '../text-layout';
import { similarity } from '../similarity';
import { paymentCategory, cardsOf } from '../links';

/** "y | x:texto | x:texto" por renglón, como sale del PDF. */
const page = (text: string): Page =>
  groupRows(
    text
      .trim()
      .split('\n')
      .flatMap((r): Cell[] => {
        const [y, ...cells] = r.split('|').map((x) => x.trim());
        return cells.map((c) => {
          const i = c.indexOf(':');
          return { x: +c.slice(0, i), y: +y, text: c.slice(i + 1) };
        });
      })
  );

const NU_COVER = (minimum: string) => `
620 | 100:Persona Prueba | 292:Tus tarjetas
584 | 292:• • • • 1111 | 385:• • • • 2222
530 | 191:09 DIC 2026 | 294:19 NOV 2026 | 405:20 OCT 2026 - 18 NOV
456 | 302:Deuda a pagar este mes | 465:$60.000,00
437 | 302:Intereses | 467:+ $500,00
381 | 302:Cargos por conversión | 472:+ $0,00
319 | 302:PAGO MÍNIMO | 466:${minimum}
299 | 302:Deuda restante | 459:+ $90.000,00
100 | 108:Nu Financiera`;
const NU_ENTRIES = `
694 | 97:10 NOV | 136:Panadería | 191:$50.000,00 | 238:1 de 1 | 275:$50.000,00 | 324:2.07% | 351:$0,00 | 403:$50.000,00 | 467:$0,00
685 | 97:2026 | 136:Aurora
658 | 97:10 SEP | 136:Librería Faro | 191:$100.000,00 | 238:3 de 10 | 275:$10.000,00 | 324:2.07% | 351:$500,00 | 403:$10.500,00 | 467:$70.000,00
649 | 97:2026
622 | 97:09 NOV | 136:Pago | 191:$30.000,00 | 403:$0,00 | 467:$0,00
613 | 97:2026`;

describe('lector de Nu', () => {
  it('lee los movimientos y suma el pago mínimo', () => {
    const e = readStatement([page(NU_COVER('$60.500,00')), page(NU_ENTRIES)]);
    expect(e.numbers).toEqual(['1111', '2222']);
    expect(
      e.lines.map((l) => [l.description, l.date, l.installment, l.principal])
    ).toEqual([
      ['Panadería Aurora', '2026-11-10', 1, 50_000],
      ['Librería Faro', '2026-09-10', 3, 10_000],
      ['Pago a la tarjeta', '2026-11-09', null, 0],
    ]);
    expect(e.sumChecks.every((c) => c.matches)).toBe(true);
  });

  it('dice cuándo no suma', () => {
    const e = readStatement([page(NU_COVER('$99.000,00')), page(NU_ENTRIES)]);
    expect(e.sumChecks.find((c) => c.name === 'Pago mínimo')?.matches).toBe(
      false
    );
  });
});

const FALABELLA = (minimum = '$ 96.500,00') => [
  page(`
700 | 50:Tarjeta de Crédito CMR
690 | 50:Persona Prueba | 320:Número de tu Tarjeta
680 | 320:4000 12** **** 3333
670 | 320:09 dic. 2026 | 420:20 oct. 2026 al 19 nov. 2026
660 | 50:Tu pago mínimo es: | 200:${minimum} | 320:Tu pago total es: | 450:$ 250.000,00
640 | 50:+Deuda a pagar este mes: | 250:$ 60.000,00
630 | 50:+Avances: | 250:$ 20.000,00
620 | 50:+Intereses corrientes: | 250:$ 8.000,00
610 | 50:+Intereses mora: | 250:$ 500,00
600 | 50:+Seguro de vida deudor: | 250:$ 3.000,00
590 | 50:+Cuota de manejo: | 250:$ 5.000,00`),
  page(`
700 | 50:Detalle de tus movimientos
680 | 50:10/11/2026 | 120:Panadería Aurora | 300:$ 50.000,00 | 380:1 de 1 | 420:$ 50.000,00 | 480:$ 0,00 | 540:25,50%
670 | 50:05/09/2026 | 120:Librería Faro | 300:$ 100.000,00 | 380:3 de 10 | 420:$ 10.000,00 | 480:$ 70.000,00 | 540:25,50%
660 | 50:01/11/2026 | 120:Avance en efectivo | 300:$ 40.000,00 | 380:1 de 2 | 420:$ 20.000,00 | 480:$ 20.000,00 | 540:25,50%
650 | 50:02/11/2026 | 120:Pago recibido | 300:-$ 30.000,00
640 | 50:19/11/2026 | 120:Cobro seguro vida deudor | 420:$ 3.000,00
630 | 50:19/11/2026 | 120:Cobro cuota manejo | 420:$ 5.000,00`),
  page(`
700 | 50:Información importante
680 | 50:10/11/2026 | 120:Ejemplo que no es un cobro | 420:$ 9.000,00`),
];

describe('lector de Falabella', () => {
  it('lee los movimientos y saca los intereses del resumen', () => {
    const e = readStatement(FALABELLA());
    expect(e).toMatchObject({
      bank: 'falabella',
      holder: 'Persona Prueba',
      lastFour: '3333',
      start: '2026-10-20',
      cutoff: '2026-11-19',
      dueDate: '2026-12-09',
      minimumPayment: 96_500,
      totalPayment: 250_000,
    });
    expect(
      e.lines.map((l) => [
        l.type,
        l.fee ?? null,
        l.date,
        l.amount,
        l.installment,
        l.installments,
        l.principal,
        l.balance,
        l.rate,
      ])
    ).toEqual([
      ['purchase', null, '2026-11-10', 50_000, 1, 1, 50_000, 0, 25.5],
      ['purchase', null, '2026-09-05', 100_000, 3, 10, 10_000, 70_000, 25.5],
      ['cash_advance', null, '2026-11-01', 40_000, 1, 2, 20_000, 20_000, 25.5],
      ['payment', null, '2026-11-02', 30_000, null, null, 0, 0, null],
      ['fee', 'insurance', '2026-11-19', 3_000, null, null, 3_000, 0, null],
      ['fee', 'handling_fee', '2026-11-19', 5_000, null, null, 5_000, 0, null],
      ['fee', 'interest', '2026-11-19', 8_000, null, null, 8_000, 0, null],
      ['late', 'late_interest', '2026-11-19', 500, null, null, 500, 0, null],
    ]);
    expect(e.sumChecks.map((c) => c.matches)).toEqual([true, true, true]);
  });

  it('dice cuándo no suma: $10 es redondeo, $11 no', () => {
    const minimum = (t: string) =>
      readStatement(FALABELLA(t)).sumChecks.find(
        (c) => c.name === 'Pago mínimo'
      )?.matches;
    expect(minimum('$ 96.510,00')).toBe(true);
    expect(minimum('$ 96.511,00')).toBe(false);
    expect(minimum('$ 96.489,00')).toBe(false);
  });
});

const DAVIVIENDA = (dueDate: string) => [
  page(`
700 | 50:Banco Davivienda
690 | 50:Detalle pago mínimo
680 | 50:Fecha límite de pago
670 | 50:${dueDate}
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
  page(`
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
    const e = readStatement(DAVIVIENDA('INMEDIATO'));
    expect(e).toMatchObject({
      bank: 'davivienda',
      holder: 'Persona Prueba',
      lastFour: '4444',
      start: '2026-10-20',
      cutoff: '2026-11-19',
      dueDate: null,
      status: 'Bloqueada',
      minimumPayment: 83_300,
      totalPayment: 200_000,
    });
    expect(
      e.lines.map((l) => [
        l.type,
        l.fee ?? null,
        l.date,
        l.amount,
        l.installment,
        l.installments,
        l.principal,
        l.balance,
      ])
    ).toEqual([
      ['purchase', null, '2026-11-10', 50_000, 1, 1, 50_000, 0],
      ['purchase', null, '2026-09-05', 100_000, 3, 10, 10_000, 70_000],
      ['fee', 'interest', '2026-11-19', 2_000, null, null, 2_000, 0],
      ['late', 'late_interest', '2026-11-19', 300, null, null, 300, 0],
      ['payment', null, '2026-11-02', 30_000, null, null, 0, 0],
      ['refund', null, '2026-11-03', 7_000, null, null, 0, 0],
      ['fee', 'handling_fee', '2026-11-19', 5_000, null, null, 5_000, 0],
      ['fee', 'insurance', '2026-11-19', 1_000, null, null, 1_000, 0],
      ['late', 'overdue_balance', '2026-10-20', 15_000, null, null, 15_000, 0],
    ]);
    expect(e.lines[1]).toMatchObject({ reportedInterest: 2_000, rate: 24.5 });
    expect(e.sumChecks.map((c) => c.matches)).toEqual([true, true, true]);
  });

  it('lee la fecha límite cuando la hay', () => {
    expect(readStatement(DAVIVIENDA('09/DIC/2026')).dueDate).toBe('2026-12-09');
  });
});

/** El mismo extracto con un renglón de más en la página de movimientos. */
const withRow = (pages: Page[], row: string): Page[] => [
  pages[0],
  [...pages[1], ...page(row)],
  ...pages.slice(2),
];

describe('abonos que no son un pago tuyo', () => {
  it.each([
    ['Gracias Por Tu Pago', 'payment'],
    ['Devolución Librería Faro', 'refund'],
    ['Librería Faro', 'refund'],
    ['Reverso de pago', 'refund'],
  ])('en Falabella, "%s" en negativo es %s', (description, type) => {
    const e = readStatement(
      withRow(
        FALABELLA(),
        `625 | 50:03/11/2026 | 120:${description} | 300:-$ 7.000,00`
      )
    );
    expect(e.lines.find((l) => l.amount === 7_000)).toMatchObject({
      type,
      amount: 7_000,
      principal: 0,
    });
    expect(e.sumChecks.every((c) => c.matches)).toBe(true);
  });

  it('en Nu, una devolución no es una compra', () => {
    const e = readStatement([
      page(NU_COVER('$60.500,00')),
      page(
        `${NU_ENTRIES}\n590 | 97:08 NOV | 136:Devolución | 191:-$7.000,00\n581 | 97:2026 | 136:Faro`
      ),
    ]);
    expect(e.lines[e.lines.length - 1]).toMatchObject({
      type: 'refund',
      amount: 7_000,
      principal: 0,
    });
  });
});

describe('renglones de Davivienda que no se entienden', () => {
  const read = (row: string) =>
    readStatement(withRow(DAVIVIENDA('INMEDIATO'), row)).sumChecks.map((c) => [
      c.name,
      c.matches,
    ]);
  it('avisa aunque los totales den', () => {
    expect(
      read('620 | 50:04Nov2026 | 120:ALGO NUEVO | 250:$9,000')
    ).toContainEqual(['Renglones que no entendí', false]);
    // Ni por valer cero, que un total no lo notaría.
    expect(read('620 | 50:04Nov2026 | 120:ALGO NUEVO | 250:$0')).toContainEqual(
      ['Renglones que no entendí', false]
    );
  });
  it('no avisa por texto que no es un movimiento', () => {
    expect(read('620 | 50:Recuerda pagar antes del | 250:$9,000')).toHaveLength(
      3
    );
  });
});

describe('lo que no se puede leer', () => {
  it('rechaza un PDF sin texto y un banco desconocido', () => {
    expect(() => readStatement([page('700 | 10:hola')])).toThrow(ReadError);
    expect(() =>
      readStatement([page(`700 | 10:${'Banco Inventado '.repeat(10)}`)])
    ).toThrow(/No reconozco/);
  });

  it.each(['abc', '', '1,2,3', '$12.34.5'])('"%s" no es un monto', (t) => {
    expect(() => parseColombianAmount(t)).toThrow();
  });
});

it('lee montos y fechas de cada banco', () => {
  expect(parseColombianAmount('$1.234.567,89')).toBe(1_234_567.89);
  expect(parseColombianAmount('-$123.456,00')).toBe(-123_456);
  expect(parseEnglishAmount('$1,234,567')).toBe(1_234_567);
  expect(
    [
      '18 NOV 2026',
      '05 dic. 2026',
      '28Nov2026',
      '29/Oct/2026',
      '20/10/2026',
    ].map(parseDate)
  ).toEqual([
    '2026-11-18',
    '2026-12-05',
    '2026-11-28',
    '2026-10-29',
    '2026-10-20',
  ]);
  expect(() => parseDate('31/02/2026')).toThrow();
});

it('el mes de pago sale del vencimiento, o del corte si es inmediato', () => {
  expect(paymentMonthOf('2027-01-05', '2026-12-19')).toEqual({
    month: 0,
    year: 2027,
  });
  expect(paymentMonthOf(null, '2026-12-28')).toEqual({ month: 0, year: 2027 });
});

it('compara comercios sin dejarse llevar por palabras comunes', () => {
  expect(similarity('Tiendas Aurora', 'aurora mercado')).toBeGreaterThanOrEqual(
    0.5
  );
  expect(similarity('Tiendas Aurora', 'Tienda Boreal')).toBe(0);
});

describe('a qué tarjeta y categoría corresponde', () => {
  const e = { bank: 'nu' as const, numbers: ['1111'], holder: 'Ana Prueba' };
  it('usa los últimos 4 dígitos', () => {
    const t = [
      { id: 'a', bank: 'Nu', lastFour: '1111', active: true },
      { id: 'b', bank: 'Nu', lastFour: '3333', active: true },
    ];
    expect(cardsOf(e, t).map((x) => x.id)).toEqual(['a']);
  });
  it('no adivina la categoría cuando hay empate', () => {
    expect(
      paymentCategory(e, [
        { id: '1', name: 'Tarjeta Nu' },
        { id: '2', name: 'Tarjeta Nu 2' },
      ])
    ).toBeNull();
    expect(
      paymentCategory(e, [
        { id: '1', name: 'Nu Ana' },
        { id: '2', name: 'Nu Luis' },
      ])
    ).toBe('1');
    expect(paymentCategory(e, [{ id: '1', name: 'Numismática' }])).toBeNull();
  });
});

/** Agrega renglones a la carátula (primera página) de un extracto. */
const withCover = (pages: Page[], rows: string): Page[] => [
  [...pages[0], ...page(rows)],
  ...pages.slice(1),
];

const balanceOf = (e: ReturnType<typeof readStatement>) => ({
  totalBalance: e.totalBalance,
  totalBalanceSource: e.totalBalanceSource,
});

describe('saldo total de Davivienda', () => {
  // Pago mínimo $83.300 + saldo diferido de Librería Faro $70.000.
  const FALLBACK = 153_300;

  it('usa el saldo total impreso', () => {
    const e = readStatement(
      withCover(DAVIVIENDA('INMEDIATO'), '520 | 50:Saldo total | 250:$153,300')
    );
    expect(balanceOf(e)).toEqual({
      totalBalance: FALLBACK,
      totalBalanceSource: 'printed',
    });
    expect(e.sumChecks).toEqual([
      ...readStatement(DAVIVIENDA('INMEDIATO')).sumChecks,
      {
        name: 'Saldo total',
        computed: toCents(FALLBACK),
        printed: toCents(FALLBACK),
        matches: true,
      },
    ]);
  });

  it('avisa cuando el saldo impreso no coincide con el calculado', () => {
    const e = readStatement(
      withCover(DAVIVIENDA('INMEDIATO'), '520 | 50:Saldo total | 250:$500,000')
    );
    expect(balanceOf(e)).toEqual({
      totalBalance: 500_000,
      totalBalanceSource: 'printed',
    });
    expect(e.sumChecks.find((c) => c.name === 'Saldo total')).toEqual({
      name: 'Saldo total',
      computed: toCents(FALLBACK),
      printed: toCents(500_000),
      matches: false,
    });
  });

  it('calcula el saldo cuando el banco no lo imprime', () => {
    const e = readStatement(DAVIVIENDA('INMEDIATO'));
    expect(balanceOf(e)).toEqual({
      totalBalance: FALLBACK,
      totalBalanceSource: 'computed',
    });
    expect(e.sumChecks.map((c) => c.name)).toEqual([
      'Compras y cuotas del mes',
      'Intereses y cargos',
      'Pago mínimo',
    ]);
  });

  it('parte del pago mínimo impreso aunque las líneas no sumen', () => {
    const e = readStatement(
      withRow(
        DAVIVIENDA('INMEDIATO'),
        '620 | 50:19Nov2026 | 120:SEGURO | 250:00000003 | 300:$4,000'
      )
    );
    expect(e.minimumPayment).toBe(83_300);
    expect(balanceOf(e)).toEqual({
      totalBalance: FALLBACK,
      totalBalanceSource: 'computed',
    });
    expect(e.sumChecks.find((c) => c.name === 'Pago mínimo')).toEqual({
      name: 'Pago mínimo',
      computed: toCents(87_300),
      printed: toCents(83_300),
      matches: false,
    });
  });
});

describe('saldo total de Falabella', () => {
  // Pago mínimo $96.500 + saldo diferido de Librería Faro $70.000 y del avance $20.000.
  const FALLBACK = 186_500;

  it('lee el saldo total de la caja de la carátula', () => {
    const e = readStatement(
      withCover(FALABELLA(), '580 | 50:+Saldo total: | 250:$ 186.500,00')
    );
    expect(balanceOf(e)).toEqual({
      totalBalance: FALLBACK,
      totalBalanceSource: 'printed',
    });
    expect(e.sumChecks.find((c) => c.name === 'Saldo total')).toEqual({
      name: 'Saldo total',
      computed: toCents(FALLBACK),
      printed: toCents(FALLBACK),
      matches: true,
    });
  });

  it('lee el saldo total del texto de la carátula', () => {
    const e = readStatement(
      withCover(FALABELLA(), '580 | 50:Saldo total a la fecha: $ 300.000,00')
    );
    expect(balanceOf(e)).toEqual({
      totalBalance: 300_000,
      totalBalanceSource: 'printed',
    });
    expect(e.sumChecks.find((c) => c.name === 'Saldo total')).toEqual({
      name: 'Saldo total',
      computed: toCents(FALLBACK),
      printed: toCents(300_000),
      matches: false,
    });
  });

  it('calcula el saldo cuando el banco no lo imprime', () => {
    const e = readStatement(FALABELLA());
    expect(balanceOf(e)).toEqual({
      totalBalance: FALLBACK,
      totalBalanceSource: 'computed',
    });
    expect(e.sumChecks.map((c) => c.name)).toEqual([
      'Compras y cuotas del mes',
      'Seguros',
      'Pago mínimo',
    ]);
  });
});

describe('saldo total de Nu', () => {
  it('suma el pago mínimo y la deuda restante', () => {
    const e = readStatement([page(NU_COVER('$60.500,00')), page(NU_ENTRIES)]);
    expect(e.minimumPayment).toBe(60_500);
    expect(balanceOf(e)).toEqual({
      totalBalance: 150_500,
      totalBalanceSource: 'computed',
    });
  });
});
