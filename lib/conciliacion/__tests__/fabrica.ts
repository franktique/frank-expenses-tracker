import { conLlaves } from '../lectores/comun';
import type {
  ExtractoGuardado,
  GastoRegistrado,
  LineaExtracto,
} from '@/types/conciliacion';

let n = 0;

export const linea = (
  x: Partial<LineaExtracto> = {}
): Omit<LineaExtracto, 'key'> => {
  const valor = x.valor ?? 50_000;
  return {
    tipo: 'compra',
    fecha: '2026-11-10',
    descripcion: 'Panadería Aurora',
    cuota: 1,
    cuotas: 1,
    capital: valor,
    interes: 0,
    comision: 0,
    saldo: 0,
    tasa: 2,
    ...x,
    valor,
  };
};

export const extracto = (
  lineas: Omit<LineaExtracto, 'key'>[],
  x: Partial<ExtractoGuardado> = {}
): ExtractoGuardado => ({
  id: 'e1',
  banco: 'nu',
  titular: 'Persona Prueba',
  ultimos4: '1111',
  numeros: ['1111'],
  desde: '2026-10-20',
  corte: '2026-11-19',
  vence: '2026-12-09',
  pagoMinimo: 0,
  pagoTotal: 0,
  estado: null,
  controles: [],
  seccionesAjenas: [],
  creditCardId: 'c1',
  tarjetaIds: ['c1'],
  categoriaPagoId: null,
  mesPago: 11,
  anioPago: 2026,
  lineas: conLlaves(lineas),
  ...x,
});

export const gasto = (x: Partial<GastoRegistrado> = {}): GastoRegistrado => ({
  id: `g${++n}`,
  fecha: '2026-11-10',
  descripcion: 'Panadería Aurora',
  tienda: null,
  monto: 50_000,
  metodo: 'credit',
  creditCardId: 'c1',
  categoriaId: 'k1',
  categoria: 'Mercado',
  periodo: 'Noviembre 2026',
  pendiente: false,
  ...x,
});
