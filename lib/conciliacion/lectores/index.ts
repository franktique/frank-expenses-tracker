import type { ExtractoLeido } from '@/types/conciliacion';
import type { Pagina } from '../texto';
import { LecturaError, textoDe, type Lector } from './comun';
import { lectorDavivienda } from './davivienda';
import { lectorFalabella } from './falabella';
import { lectorNu } from './nu';

const LECTORES: Lector[] = [lectorNu, lectorFalabella, lectorDavivienda];

export function leerExtracto(paginas: Pagina[]): ExtractoLeido {
  if (textoDe(paginas).trim().length < 80) {
    throw new LecturaError(
      'El PDF no tiene texto: parece una foto o un escaneo. Descarga el extracto desde la app del banco.'
    );
  }
  const lector = LECTORES.find((l) => l.reconoce(paginas));
  if (!lector) {
    throw new LecturaError(
      'No reconozco este extracto. Por ahora leo tarjetas de Nu, Banco Falabella y Davivienda.'
    );
  }
  return lector.leer(paginas);
}

export { LecturaError } from './comun';
