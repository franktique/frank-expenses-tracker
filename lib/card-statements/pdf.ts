import { getDocumentProxy } from 'unpdf';
import { groupRows, type Cell, type Page } from './text-layout';

export class PdfPasswordError extends Error {
  constructor(public readonly attempted: boolean) {
    super('El PDF pide clave');
  }
}

/** Extrae el texto con posición de un PDF. El archivo no se guarda. */
export async function readPdf(
  data: Uint8Array,
  password?: string
): Promise<Page[]> {
  let doc;
  try {
    doc = await getDocumentProxy(data, password ? { password: password } : {});
  } catch (error) {
    if ((error as Error)?.name === 'PasswordException') {
      throw new PdfPasswordError(Boolean(password));
    }
    throw error;
  }
  const pages: Page[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const content = await page.getTextContent();
    const cells: Cell[] = [];
    for (const item of content.items as any[]) {
      const text = (item.str ?? '').trim();
      if (!text) continue;
      cells.push({ x: item.transform[4], y: item.transform[5], text });
    }
    pages.push(groupRows(cells));
  }
  return pages;
}
