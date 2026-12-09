import { type NextRequest, NextResponse } from 'next/server';
import { LecturaError, leerExtracto } from '@/lib/conciliacion/lectores';
import { leerPdf, PdfConClaveError } from '@/lib/conciliacion/pdf';
import { guardarExtracto } from '@/lib/conciliacion/servidor';
import { faltaTabla } from '@/lib/conciliacion/tablas';
import type { ExtractoLeido } from '@/types/conciliacion';

export const runtime = 'nodejs';

// Vercel corta los cuerpos de más de 4,5 MB.
const MAXIMO = 4 * 1024 * 1024;

const fallo = (codigo: string, error: string, status: number) =>
  NextResponse.json({ codigo, error }, { status });

/** Recibe un PDF, lo lee, guarda sus líneas y descarta el archivo. */
export async function POST(request: NextRequest) {
  let leido: ExtractoLeido;
  try {
    const form = await request.formData();
    const archivo = form.get('archivo');
    const clave = form.get('clave');
    if (!(archivo instanceof File)) {
      return fallo('sin_archivo', 'No llegó ningún archivo', 400);
    }
    if (archivo.size > MAXIMO) {
      return fallo('muy_grande', 'El PDF pesa más de 4 MB', 413);
    }
    const datos = new Uint8Array(await archivo.arrayBuffer());
    if (String.fromCharCode(...datos.slice(0, 1024)).indexOf('%PDF') < 0) {
      return fallo('no_es_pdf', 'No es un PDF', 415);
    }
    leido = leerExtracto(
      await leerPdf(
        datos,
        typeof clave === 'string' && clave ? clave : undefined
      )
    );
  } catch (error) {
    if (error instanceof PdfConClaveError) {
      return error.intentada
        ? fallo('clave_mala', 'Esa clave no abre el PDF', 422)
        : fallo('pide_clave', 'El PDF tiene clave', 422);
    }
    if (error instanceof LecturaError) {
      return fallo('no_reconocido', error.message, 422);
    }
    // El mensaje original puede traer datos del extracto: no se registra.
    console.error('No se pudo leer un extracto:', (error as Error)?.name);
    return fallo(
      'no_legible',
      'No pude leer este PDF. Descárgalo otra vez desde el banco.',
      422
    );
  }

  try {
    const guardado = await guardarExtracto(leido);
    return NextResponse.json(
      {
        ...guardado,
        banco: leido.banco,
        ultimos4: leido.ultimos4,
        pagoMinimo: leido.pagoMinimo,
        lineas: leido.lineas.length,
        cuadra: leido.controles.every((c) => c.cuadra),
        seccionesAjenas: leido.seccionesAjenas,
      },
      { status: guardado.reemplazo ? 200 : 201 }
    );
  } catch (error) {
    if (faltaTabla(error)) {
      return fallo('sin_tablas', 'Falta preparar la conciliación', 409);
    }
    console.error('No se pudo guardar un extracto:', (error as Error)?.message);
    return fallo('no_guardado', 'No se pudo guardar el extracto', 500);
  }
}
