import { conciliar, llavePareja, pendiente } from '../conciliar';
import { extracto, gasto, linea } from './fabrica';
import type { ExtractoGuardado, GastoRegistrado } from '@/types/conciliacion';

const correr = (extractos: ExtractoGuardado[], gastos: GastoRegistrado[]) =>
  conciliar({
    extractos,
    gastos,
    historialDesde: '2026-01-01',
    decisiones: [],
  });
const uno = (e: ExtractoGuardado, gastos: GastoRegistrado[]) =>
  correr([e], gastos).lineas[0];

describe('conciliar', () => {
  it('cuadra el mismo valor en la misma tarjeta', () => {
    expect(uno(extracto([linea()]), [gasto()]).veredicto).toBe('cuadra');
  });

  it('una compra a cuotas se compara por su valor total', () => {
    const l = linea({
      valor: 1_200_000,
      cuota: 2,
      cuotas: 12,
      capital: 100_000,
      interes: 20_000,
      saldo: 1_000_000,
      fecha: '2026-10-05',
    });
    const r = uno(extracto([l]), [
      gasto({ monto: 1_200_000, fecha: '2026-10-05' }),
    ]);
    expect(r.veredicto).toBe('cuadra');
    expect(r.aPagar).toBe(120_000);
  });

  it.each([
    ['otra tarjeta', { creditCardId: 'c2' }],
    ['ninguna tarjeta', { creditCardId: null }],
    ['efectivo', { creditCardId: null, metodo: 'cash' }],
  ])('reconoce un gasto puesto en %s', (_n, x) => {
    const r = uno(extracto([linea()]), [gasto(x)]);
    expect(r.veredicto).toBe('tarjeta_equivocada');
    expect(r.gastos).toHaveLength(1);
  });

  it('un efectivo del mismo valor en otro comercio no es el mismo gasto', () => {
    const g = gasto({
      descripcion: 'Zapatos',
      metodo: 'cash',
      creditCardId: null,
    });
    expect(uno(extracto([linea()]), [g]).veredicto).toBe('no_registrado');
  });

  it('no llama tarjeta equivocada si el gasto ya respalda otro cobro', () => {
    const a = extracto([linea()]);
    const b = extracto([linea()], {
      id: 'e2',
      ultimos4: '2222',
      numeros: ['2222'],
      creditCardId: 'c2',
      tarjetaIds: ['c2'],
    });
    const r = correr([a, b], [gasto()]);
    expect(r.lineas.map((l) => l.veredicto)).toEqual(['cuadra', 'sospechoso']);
  });

  it('dice que no está registrado', () => {
    expect(uno(extracto([linea()]), []).veredicto).toBe('no_registrado');
  });

  it('no culpa a lo que es anterior a usar la app', () => {
    expect(uno(extracto([linea({ fecha: '2025-06-01' })]), []).veredicto).toBe(
      'sin_historial'
    );
  });

  it('detecta el monto mal escrito', () => {
    expect(uno(extracto([linea()]), [gasto({ monto: 45_000 })]).veredicto).toBe(
      'monto_distinto'
    );
  });

  it('avisa del doble cobro solo si se registró uno', () => {
    const e = extracto([linea(), linea()]);
    const r = correr([e], [gasto()]).lineas;
    expect(r.map((l) => l.veredicto).sort()).toEqual(['cuadra', 'sospechoso']);
    expect(
      correr([e], [gasto(), gasto()]).lineas.every(
        (l) => l.veredicto === 'cuadra'
      )
    ).toBe(true);
  });

  it('marca la cuota que no corresponde a la fecha', () => {
    const l = linea({
      fecha: '2026-08-10',
      cuota: 9,
      cuotas: 12,
      saldo: 10_000,
    });
    expect(uno(extracto([l]), [gasto({ fecha: '2026-08-10' })]).veredicto).toBe(
      'sospechoso'
    );
  });

  it('marca el interés en una compra a una cuota', () => {
    expect(uno(extracto([linea({ interes: 900 })]), [gasto()]).veredicto).toBe(
      'sospechoso'
    );
  });

  it('el interés de mora siempre espera respuesta', () => {
    const l = linea({
      tipo: 'mora',
      cargo: 'interes_mora',
      cuota: null,
      cuotas: null,
    });
    const r = uno(extracto([l]), []);
    expect(r.veredicto).toBe('cargo_banco');
    expect(pendiente(r)).toBe(true);
  });

  it('un cobro partido en dos gastos cuadra', () => {
    const r = uno(extracto([linea()]), [
      gasto({ monto: 30_000 }),
      gasto({ monto: 20_000 }),
    ]);
    expect(r.veredicto).toBe('cuadra');
    expect(r.gastos).toHaveLength(2);
  });

  it('separa el repetido de lo que el banco no cobró', () => {
    const r = correr(
      [extracto([linea()])],
      [gasto(), gasto(), gasto({ monto: 9_999, descripcion: 'Otra cosa' })]
    );
    expect(r.sobrantes.map((s) => s.tipo).sort()).toEqual([
      'duplicado_app',
      'no_cobrado',
    ]);
  });

  it('una decisión cierra la línea', () => {
    const e = extracto([linea()]);
    const r = conciliar({
      extractos: [e],
      gastos: [],
      historialDesde: '2026-01-01',
      decisiones: [
        { extractoId: 'e1', key: e.lineas[0].key, decision: 'correcto' },
      ],
    });
    expect(pendiente(r.lineas[0])).toBe(false);
  });

  it('el orden de entrada no cambia el resultado', () => {
    const e = extracto([
      linea(),
      linea({ valor: 15_000 }),
      linea({ valor: 15_000, fecha: '2026-11-12' }),
    ]);
    const gs = [
      gasto(),
      gasto({ monto: 15_000, fecha: '2026-11-12' }),
      gasto({ monto: 15_000 }),
    ];
    expect(correr([e], gs)).toEqual(correr([e], [...gs].reverse()));
  });

  it.each([
    ['mismo nombre, 7 días', 'Panadería Aurora', '2026-11-17', 'cuadra'],
    ['mismo nombre, 8 días', 'Panadería Aurora', '2026-11-18', 'no_registrado'],
    ['otro nombre, 3 días', 'Desayuno', '2026-11-13', 'cuadra'],
    ['otro nombre, 4 días', 'Desayuno', '2026-11-14', 'no_registrado'],
  ])('la fecha puede correrse: %s', (_, descripcion, fecha, veredicto) => {
    const r = uno(extracto([linea()]), [gasto({ descripcion, fecha })]);
    expect(r.veredicto).toBe(veredicto);
  });

  it('busca el pago que recibió el banco, y avisa si falta', () => {
    const e = extracto([linea({ tipo: 'pago', valor: 90_000 })], {
      categoriaPagoId: 'kp',
    });
    const pago = gasto({ monto: 90_000, categoriaId: 'kp', metodo: 'debit' });
    expect(uno(e, [pago])).toMatchObject({
      veredicto: 'pago',
      gastos: [{ id: pago.id }],
      alertas: [],
    });
    expect(uno(e, []).alertas[0].tipo).toBe('pago_sin_registrar');
  });

  it('un saldo en mora con el pago registrado dice que lo reclames', () => {
    const e = extracto(
      [linea({ tipo: 'mora', cargo: 'saldo_mora', valor: 90_000 })],
      { categoriaPagoId: 'kp' }
    );
    const partes = [
      gasto({ monto: 40_000, categoriaId: 'kp', metodo: 'debit' }),
      gasto({ monto: 50_000, categoriaId: 'kp', metodo: 'debit' }),
    ];
    const r = uno(e, partes);
    expect(r.veredicto).toBe('cargo_banco');
    expect(r.gastos).toHaveLength(2);
    expect(r.alertas[0].texto).toContain('90.000');
    expect(uno(e, []).alertas[0].texto).not.toContain('90.000');
  });

  it('un avance es un cobro como una compra', () => {
    const e = extracto([linea({ tipo: 'avance' })]);
    expect(uno(e, [gasto()]).veredicto).toBe('cuadra');
  });

  describe('el nombre del comercio manda', () => {
    it('dos gastos ajenos que suman igual no respaldan un cobro', () => {
      const e = extracto([linea({ descripcion: 'Casino', valor: 90_000 })]);
      const r = uno(e, [
        gasto({ descripcion: 'Corte de pelo', monto: 35_000 }),
        gasto({ descripcion: 'Almuerzo', monto: 55_000 }),
      ]);
      expect(r.veredicto).toBe('no_registrado');
    });

    it('un cobro parecido en valor no se queda con el gasto de otra tarjeta', () => {
      const a = extracto([linea({ descripcion: 'Domicilio' })]);
      const b = extracto([linea()], { id: 'e2', tarjetaIds: ['c2'] });
      const r = correr([a, b], [gasto()]).lineas;
      expect(r.map((l) => l.veredicto)).toEqual([
        'no_registrado',
        'tarjeta_equivocada',
      ]);
    });

    it('con otro nombre exige el valor exacto, y lo dice', () => {
      const e = extracto([linea({ valor: 200_000 })]);
      const otro = (monto: number) =>
        uno(e, [gasto({ descripcion: 'Gasolina', monto })]);
      expect(otro(200_000)).toMatchObject({
        veredicto: 'cuadra',
        soloPorValor: true,
      });
      expect(otro(199_000).veredicto).toBe('no_registrado');
      expect(uno(e, [gasto({ monto: 199_000 })])).toMatchObject({
        veredicto: 'cuadra',
        soloPorValor: false,
      });
    });

    it('la categoría no es el nombre', () => {
      const e = extracto([linea({ descripcion: 'Mercadolibre' })]);
      const g = gasto({ descripcion: 'Frutas', monto: 60_000 });
      expect(uno(e, [g]).veredicto).toBe('no_registrado');
    });
  });

  it('un gasto igual con otro nombre no es un repetido', () => {
    const e = extracto([linea()]);
    const cena = gasto({ descripcion: 'Cena con amigos' });
    const r = correr([e], [gasto(), cena]).sobrantes;
    expect(r).toMatchObject([{ tipo: 'no_cobrado', gemelo: null }]);
  });

  it('una compra a cuotas con el valor mal escrito', () => {
    const l = linea({ valor: 1_200_000, cuota: 1, cuotas: 12 });
    const r = correr([extracto([l])], [gasto({ monto: 1_250_000 })]);
    expect(r.lineas[0].veredicto).toBe('monto_distinto');
    expect(r.sobrantes).toEqual([]);
  });

  it('un interés raro no tapa la tarjeta equivocada', () => {
    const e = extracto([linea({ interes: 900 })]);
    const r = uno(e, [gasto({ creditCardId: 'c2' })]);
    expect(r.veredicto).toBe('tarjeta_equivocada');
    expect(r.alertas[0].tipo).toBe('interes_alto');
  });

  it('dos pagos iguales necesitan dos gastos', () => {
    const p = linea({ tipo: 'pago', valor: 80_000 });
    const e = extracto([p, p], { categoriaPagoId: 'kp' });
    const g = gasto({ monto: 80_000, categoriaId: 'kp', metodo: 'debit' });
    const r = correr([e], [g]).lineas;
    expect(r.map((l) => l.gastos.length).sort()).toEqual([0, 1]);
  });
});

describe('rechazar el gasto asignado', () => {
  const e = extracto([linea()]);
  const con = (
    decision: 'es_este' | 'no_es_este',
    g: GastoRegistrado,
    linea: 'correcto' | 'reclamar' | null = null
  ) =>
    conciliar({
      extractos: [e],
      gastos: [g],
      historialDesde: '2026-01-01',
      decisiones: [
        { extractoId: e.id, key: llavePareja(e.lineas[0].key, g.id), decision },
        ...(linea
          ? [{ extractoId: e.id, key: e.lineas[0].key, decision: linea }]
          : []),
      ],
    }).lineas[0];
  const otro = gasto({ descripcion: 'Gasolina Terpel Centro', tienda: null });

  it('un gasto con otro nombre vuelve a quedar por aclarar', () => {
    expect(uno(e, [otro]).soloPorValor).toBe(true);
    const l = con('no_es_este', otro);
    expect(l.veredicto).toBe('no_registrado');
    expect(l.decision).toBeNull();
    expect(pendiente(l)).toBe(true);
  });

  it('el rechazo sigue en pie al reclamar o ignorar el cobro', () => {
    for (const d of ['reclamar', 'correcto'] as const) {
      expect(con('no_es_este', otro, d)).toMatchObject({
        gastos: [],
        decision: d,
      });
    }
  });

  it('confirmado, deja de preguntarse', () => {
    expect(con('es_este', otro)).toMatchObject({
      veredicto: 'cuadra',
      soloPorValor: false,
    });
  });

  it.each([
    ['en efectivo', { metodo: 'cash', creditCardId: null }],
    ['cinco días después', { fecha: '2026-11-15' }],
  ])('propone el gasto del mismo valor %s, y no lo da por sobrante', (_, x) => {
    const g = gasto({ descripcion: 'Mercado', ...x });
    const r = correr([e], [g]);
    expect(r.lineas[0]).toMatchObject({
      veredicto: 'no_registrado',
      candidato: g,
    });
    expect(r.sobrantes).toEqual([]);
    const no = con('no_es_este', g);
    expect(no.candidato).toBeNull();
  });
});
