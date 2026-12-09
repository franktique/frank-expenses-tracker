import { montosDe } from '@/components/conciliacion/cubetas';
import { botonReclamo, textoReclamo } from '@/components/conciliacion/reclamo';
import { conciliar, pendiente } from '../conciliar';
import { totalPorAclarar } from '@/components/conciliacion/cubetas';
import { extracto, gasto, linea } from './fabrica';

const correr = (lineas: ReturnType<typeof linea>[], gastos = [gasto()]) => {
  const e = extracto(lineas);
  return {
    e,
    ls: conciliar({
      extractos: [e],
      gastos,
      historialDesde: '2026-01-01',
      decisiones: [],
    }).lineas,
  };
};

it('las partes suman lo que cobra el banco y las dudas suman el titular', () => {
  const { ls } = correr(
    [linea()],
    [gasto({ monto: Math.round(linea().valor * 0.9) })]
  );
  expect(ls[0].veredicto).toBe('monto_distinto');
  const m = montosDe(ls);
  expect(Array.from(m.values()).reduce((a, b) => a + b, 0)).toBe(ls[0].aPagar);
  expect(m.get('valor')).toBe(totalPorAclarar(ls.filter(pendiente)));
});

it('un doble cobro no se reclama como desconocido', () => {
  const { e, ls } = correr([linea({ key: 'a' }), linea({ key: 'b' })]);
  const doble = ls.find((l) => l.veredicto === 'sospechoso')!;
  expect(botonReclamo(doble)).toBe('Me cobraron de más');
  expect(textoReclamo([doble], e)).not.toMatch(/reconozco/i);
});

it('un cobro sin gasto sí se reclama como desconocido', () => {
  const { e, ls } = correr([linea()], []);
  expect(botonReclamo(ls[0])).toBe('No lo reconozco');
  expect(textoReclamo(ls, e)).toMatch(/No reconozco/);
});
