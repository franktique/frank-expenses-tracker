/**
 * Prueba la conciliación con extractos reales y gastos inventados:
 *   control  - todo bien registrado: cero hallazgos de registro;
 *   plantado - errores conocidos: cada uno aparece con su nombre.
 *
 *   pnpm conciliacion:probar /ruta/a/la/carpeta
 */
import { conciliar } from '../../lib/conciliacion/conciliar';
import { aPagar, sumar } from '../../lib/conciliacion/lectores/comun';
import {
  escenarioConErrores,
  escenarioLimpio,
  INICIO_HISTORIAL,
  type Escenario,
} from './escenario';
import { leerCarpeta } from './leer-carpeta';

const dir = process.argv[2];
if (!dir) {
  console.error('Uso: pnpm conciliacion:probar /ruta/a/la/carpeta');
  process.exit(2);
}
let fallas = 0;
const revisar = (ok: boolean, texto: string) => {
  if (!ok) fallas++;
  console.log(`  ${ok ? 'ok   ' : 'FALLA'} ${texto}`);
};

async function main() {
  const extractos = await leerCarpeta(dir);
  const correr = (s: Escenario, historialDesde: string) => {
    const r = conciliar({
      extractos,
      gastos: s.gastos,
      historialDesde,
      decisiones: [],
    });
    const total = extractos.reduce((n, e) => n + e.lineas.length, 0);
    revisar(
      r.lineas.length === total,
      `cada una de las ${total} líneas tiene un veredicto`
    );
    for (const e of extractos) {
      const suma = sumar(
        r.lineas.filter((l) => l.extractoId === e.id),
        (l) => l.aPagar
      );
      revisar(
        Math.abs(suma - e.pagoMinimo) <= 10,
        `${e.id}: veredictos suman ${suma}, el banco cobra ${e.pagoMinimo}`
      );
    }
    void aPagar;
    return r;
  };

  console.log('Control: todo registrado como es');
  const limpio = correr(escenarioLimpio(extractos), '2000-01-01');
  for (const v of [
    'tarjeta_equivocada',
    'no_registrado',
    'monto_distinto',
  ] as const) {
    const n = limpio.lineas.filter((l) => l.veredicto === v).length;
    revisar(n === 0, `${v}: ${n}`);
  }
  revisar(
    limpio.sobrantes.length === 0,
    `gastos que el banco no cobró: ${limpio.sobrantes.length}`
  );

  console.log('Errores plantados');
  const s = escenarioConErrores(extractos);
  const r = correr(s, INICIO_HISTORIAL);
  for (const p of s.plantados) {
    if (p.espera === 'no_cobrado' || p.espera === 'duplicado_app') {
      const x = r.sobrantes.find((q) =>
        p.donde.split('|').includes(q.gasto.id)
      );
      revisar(
        x?.tipo === p.espera,
        `${p.error} -> ${x?.tipo ?? 'no apareció'}`
      );
      continue;
    }
    const ls = r.lineas.filter((l) =>
      p.donde.split('~').includes(`${l.extractoId}#${l.linea.key}`)
    );
    const bien = ls.filter(
      (l) =>
        l.veredicto === p.espera &&
        (!p.alerta || l.alertas.some((a) => a.tipo === p.alerta))
    );
    revisar(
      bien.length === 1,
      `${p.error} -> ${ls.map((l) => l.veredicto).join(', ')}`
    );
  }
  const esperados = new Set(s.plantados.flatMap((p) => p.donde.split('~')));
  const deMas = r.lineas.filter(
    (l) =>
      ['tarjeta_equivocada', 'no_registrado', 'monto_distinto'].includes(
        l.veredicto
      ) && !esperados.has(`${l.extractoId}#${l.linea.key}`)
  );
  revisar(
    deMas.length === 0,
    `hallazgos que nadie plantó: ${deMas.length} ${deMas.map((l) => `${l.linea.descripcion} ${l.linea.valor} ${l.veredicto}`).join('; ')}`
  );
  console.log(fallas ? `\n${fallas} fallas` : '\nTodo bien');
  process.exit(fallas ? 1 : 0);
}
main();
