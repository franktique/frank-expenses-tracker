import type { ParsedStatement } from '@/types/card-statements';
import type { Page } from '../text-layout';
import { ReadError, textOf, type Reader } from './common';
import { daviviendaReader } from './davivienda';
import { falabellaReader } from './falabella';
import { nuReader } from './nu';

const READERS: Reader[] = [nuReader, falabellaReader, daviviendaReader];

export function readStatement(pages: Page[]): ParsedStatement {
  if (textOf(pages).trim().length < 80) {
    throw new ReadError(
      'El PDF no tiene texto: parece una foto o un escaneo. Descarga el extracto desde la app del banco.'
    );
  }
  const reader = READERS.find((l) => l.recognizes(pages));
  if (!reader) {
    throw new ReadError(
      'No reconozco este extracto. Por ahora leo tarjetas de Nu, Banco Falabella y Davivienda.'
    );
  }
  return reader.read(pages);
}

export { ReadError } from './common';
