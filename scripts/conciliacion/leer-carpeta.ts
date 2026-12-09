import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';
import { mesDePago } from '../../lib/conciliacion/formato';
import { leerExtracto } from '../../lib/conciliacion/lectores';
import { leerPdf } from '../../lib/conciliacion/pdf';
import type { ExtractoGuardado } from '../../types/conciliacion';

/** Extractos de una carpeta, con la tarjeta que les da `tarjetaDe`. */
export async function leerCarpeta(
  dir: string,
  tarjetaDe = (e: { banco: string; ultimos4: string }) =>
    `t-${e.banco}-${e.ultimos4}`
): Promise<ExtractoGuardado[]> {
  const salida: ExtractoGuardado[] = [];
  for (const f of readdirSync(dir)
    .filter((x) => /\.pdf$/i.test(x))
    .sort()) {
    const e = leerExtracto(
      await leerPdf(new Uint8Array(readFileSync(join(dir, f))))
    );
    const { mes, anio } = mesDePago(e.vence, e.corte);
    const id = tarjetaDe(e);
    salida.push({
      ...e,
      id: `${e.banco}-${e.ultimos4}`,
      creditCardId: id,
      tarjetaIds: [id],
      categoriaPagoId: null,
      mesPago: mes,
      anioPago: anio,
    });
  }
  return salida;
}
