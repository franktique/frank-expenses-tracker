/**
 * Lee extractos reales y dice si cada uno suma su propio total.
 *   pnpm extractos:probar /ruta/a/la/carpeta [--lineas]
 */
import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { leerExtracto } from '../../lib/conciliacion/lectores';
import { leerPdf } from '../../lib/conciliacion/pdf';

const [dir, ...opciones] = process.argv.slice(2);
if (!dir) {
  console.error('Uso: pnpm extractos:probar /ruta/a/la/carpeta [--lineas]');
  process.exit(2);
}

async function main() {
  let malos = 0;
  for (const f of readdirSync(dir)
    .filter((x) => /\.pdf$/i.test(x))
    .sort()) {
    try {
      const datos = new Uint8Array(readFileSync(join(dir, f)));
      const e = leerExtracto(await leerPdf(datos));
      const ok = e.controles.every((c) => c.cuadra);
      if (!ok) malos++;
      console.log(
        `${ok ? 'CUADRA ' : 'NO SUMA'} ${f}\n        ${e.banco} ${e.numeros.join('/')} · corte ${e.corte} · vence ${e.vence ?? 'inmediato'} · ${e.lineas.length} líneas · mínimo ${e.pagoMinimo} · total ${e.pagoTotal}${e.estado ? ` · ${e.estado}` : ''}`
      );
      for (const c of e.controles) {
        console.log(
          `        ${c.cuadra ? 'ok' : 'NO'} ${c.nombre}: ${c.calculado} vs ${c.impreso}`
        );
      }
      for (const s of e.seccionesAjenas) {
        console.log(
          `        además trae: ${s.etiqueta} ${s.valor ?? ''} ${s.vence ?? ''}`
        );
      }
      if (opciones.includes('--lineas')) {
        for (const l of e.lineas) {
          console.log(
            `          ${l.tipo.padEnd(7)} ${l.fecha} ${l.descripcion.padEnd(30)} ${l.valor} ${l.cuota}/${l.cuotas} cap ${l.capital} int ${l.interes} com ${l.comision}${l.prepagada ? ' prepagada' : ''}`
          );
        }
      }
    } catch (error) {
      malos++;
      console.log(`ERROR   ${f}\n        ${(error as Error).message}`);
    }
  }
  process.exit(malos ? 1 : 0);
}

main();
