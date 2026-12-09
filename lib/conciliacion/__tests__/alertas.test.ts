import {
  alertasDeLinea,
  casiElMismoDia,
  cuotaEsperada,
  interesTotal,
  tasaMensual,
  textoDobleCobro,
} from '../alertas';
import { palabras, similitud } from '../similitud';
import { extracto, linea } from './fabrica';
import type { ExtractoGuardado, LineaExtracto } from '@/types/conciliacion';

const avisos = (
  l: Partial<LineaExtracto>,
  e: Partial<ExtractoGuardado> = {}
) => {
  const ex = extracto([linea(l)], e);
  return alertasDeLinea(ex.lineas[0], ex).map((a) => [a.tipo, a.grave]);
};
const texto = (
  l: Partial<LineaExtracto>,
  e: Partial<ExtractoGuardado> = {}
) => {
  const ex = extracto([linea(l)], e);
  return alertasDeLinea(ex.lineas[0], ex)[0].texto.replace(/\s/g, ' ');
};

describe('cobros raros', () => {
  it('una compra normal, un cargo y un pago no avisan nada', () => {
    expect(avisos({})).toEqual([]);
    expect(avisos({ tipo: 'cargo', interes: 900 })).toEqual([]);
    expect(avisos({ tipo: 'pago', descripcion: 'Compra nacional' })).toEqual(
      []
    );
  });

  it.each(['COMPRA NACIONAL', 'Compra internacional '])(
    '"%s" no dice el comercio',
    (descripcion) => {
      expect(avisos({ descripcion })).toEqual([['comercio_sin_nombre', true]]);
      expect(avisos({ descripcion, tipo: 'avance' })).toHaveLength(1);
      expect(avisos({ descripcion: `${descripcion}x` })).toEqual([]);
    }
  );

  it('las cuotas que van según la fecha de corte', () => {
    expect(cuotaEsperada('2026-11-19', '2026-11-19')).toBe(1);
    expect(cuotaEsperada('2026-10-20', '2026-11-19')).toBe(1);
    expect(cuotaEsperada('2026-10-19', '2026-11-19')).toBe(2);
    expect(cuotaEsperada('2025-11-10', '2026-11-19')).toBe(13);
  });

  it.each([
    [1, []],
    [2, []],
    [3, []],
    [4, []],
    [5, [['cuota_desfasada', true]]],
  ])('van 3 cuotas y cobran la %i', (cuota, esperado) => {
    const r = avisos({ fecha: '2026-09-10', cuota, cuotas: 12 });
    expect(r.filter(([t]) => t === 'cuota_desfasada')).toEqual(
      cuota === 1 ? [['cuota_desfasada', true]] : esperado
    );
  });

  it('avisa cuánto cuesta una compra diferida, sin alarmar', () => {
    const l = { valor: 1_000_000, cuota: 1, cuotas: 12 };
    expect(avisos(l)).toEqual([['diferida', false]]);
    expect(avisos({ ...l, cuota: 2 })).toEqual([]);
    expect(texto(l)).toBe(
      'Quedó a 12 cuotas. Terminarla de pagar así cuesta unos $ 130.000 en intereses.'
    );
    // 26,82 % efectivo anual es 2 % mensual: la misma cuenta.
    expect(texto({ ...l, tasa: 26.824 }, { banco: 'falabella' })).toContain(
      '$ 130.000'
    );
    expect(texto({ ...l, tasa: null })).toBe('Quedó a 12 cuotas.');
  });

  it('las tasas', () => {
    expect(tasaMensual(26.8241795)).toBeCloseTo(0.02, 6);
    expect(interesTotal(1_000_000, 12, 0.02)).toBe(130_000);
  });

  it('el interés que no sale de la tasa impresa', () => {
    const l = { cuota: 3, cuotas: 12, fecha: '2026-09-10' };
    // 100.000 al 2 % son 2.000; hasta 2.400 es redondeo.
    const base = { ...l, saldo: 90_000, capital: 10_000, tasa: 2 };
    expect(avisos({ ...base, interes: 2_400 })).toEqual([]);
    expect(avisos({ ...base, interes: 2_401 })).toEqual([
      ['interes_alto', true],
    ]);
    // En la segunda cuota Nu cobra dos meses.
    const dos = { ...base, cuota: 2, fecha: '2026-10-10' };
    expect(avisos({ ...dos, interes: 4_700 })).toEqual([]);
    expect(avisos({ ...dos, interes: 4_701 })).toEqual([
      ['interes_alto', true],
    ]);
    // Los demás bancos no imprimen una tasa que permita la cuenta.
    expect(avisos({ ...base, interes: 9_000 }, { banco: 'falabella' })).toEqual(
      []
    );
    expect(avisos({ ...base, tasa: null, interes: 9_000 })).toEqual([]);
    expect(avisos({ cuotas: 1, interes: 1 })).toEqual([['interes_alto', true]]);
  });

  it('la mora siempre es grave', () => {
    expect(avisos({ tipo: 'mora', cargo: 'interes_mora' })).toEqual([
      ['mora', true],
    ]);
    const saldo = { tipo: 'mora', cargo: 'saldo_mora' } as const;
    expect(avisos(saldo)).toEqual([['saldo_mora', true]]);
    expect(texto(saldo)).toContain('ningún pago');
    const e = extracto([linea(saldo), linea({ tipo: 'pago' })]);
    expect(alertasDeLinea(e.lineas[0], e)[0].texto).toContain('una parte');
  });

  it('cuenta el doble cobro', () => {
    expect(textoDobleCobro(['2026-11-08', '2026-11-08'], 1)).toBe(
      'Cobrado 2 veces el 8 nov, y tú registraste 1.'
    );
    expect(textoDobleCobro(['2026-11-09', '2026-11-08', '2026-11-09'], 0)).toBe(
      'Cobrado 3 veces entre el 8 nov y el 9 nov, y tú no registraste ninguno.'
    );
    expect(textoDobleCobro(['2026-11-08', '2026-11-08'], 2)).toContain(
      'registraste 2'
    );
    expect(casiElMismoDia('2026-11-08', '2026-11-09')).toBe(true);
    expect(casiElMismoDia('2026-11-08', '2026-11-10')).toBe(false);
  });
});

describe('nombres de comercios', () => {
  it('quita tildes, signos y palabras que no dicen nada', () => {
    expect(palabras('Compra en la Panadería AURORA S.A.S.')).toEqual([
      'panaderia',
      'aurora',
    ]);
    expect(palabras('Tienda D1')).toEqual(['d1']);
  });

  it.each([
    ['Panadería Aurora', 'panaderia aurora sede norte', 1],
    ['Panadería Aurora', 'Panadería Luna', 0.5],
    ['Panader', 'Panadería', 1],
    ['Pan', 'Panadería', 0],
    ['Tienda', 'Tienda', 0],
    ['Aurora', '', 0],
  ])('%s y %s se parecen %d', (a, b, n) => {
    expect(similitud(a, b)).toBe(n);
    expect(similitud(b, a)).toBe(n);
  });
});
