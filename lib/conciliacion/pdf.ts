import { getDocumentProxy } from 'unpdf';
import { agruparRenglones, type Celda, type Pagina } from './texto';

export class PdfConClaveError extends Error {
  constructor(public readonly intentada: boolean) {
    super('El PDF pide clave');
  }
}

/** Extrae el texto con posición de un PDF. El archivo no se guarda. */
export async function leerPdf(
  datos: Uint8Array,
  clave?: string
): Promise<Pagina[]> {
  let doc;
  try {
    doc = await getDocumentProxy(datos, clave ? { password: clave } : {});
  } catch (error) {
    if ((error as Error)?.name === 'PasswordException') {
      throw new PdfConClaveError(Boolean(clave));
    }
    throw error;
  }
  const paginas: Pagina[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const pagina = await doc.getPage(n);
    const contenido = await pagina.getTextContent();
    const celdas: Celda[] = [];
    for (const item of contenido.items as any[]) {
      const texto = (item.str ?? '').trim();
      if (!texto) continue;
      celdas.push({ x: item.transform[4], y: item.transform[5], texto });
    }
    paginas.push(agruparRenglones(celdas));
  }
  return paginas;
}
