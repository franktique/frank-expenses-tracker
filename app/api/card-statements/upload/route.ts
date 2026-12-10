import { type NextRequest, NextResponse } from 'next/server';
import { ReadError, readStatement } from '@/lib/card-statements/readers';
import { readPdf, PdfPasswordError } from '@/lib/card-statements/pdf';
import { saveStatement } from '@/lib/card-statements/server';
import { isMissingTable } from '@/lib/card-statements/tables';
import type { ParsedStatement } from '@/types/card-statements';

export const runtime = 'nodejs';

// Vercel corta los cuerpos de más de 4,5 MB.
const MAX_BYTES = 4 * 1024 * 1024;

const fail = (code: string, error: string, status: number) =>
  NextResponse.json({ code, error }, { status });

/** Recibe un PDF, lo lee, guarda sus líneas y descarta el archivo. */
export async function POST(request: NextRequest) {
  let parsed: ParsedStatement;
  try {
    const form = await request.formData();
    const file = form.get('file');
    const password = form.get('password');
    if (!(file instanceof File)) {
      return fail('no_file', 'No llegó ningún archivo', 400);
    }
    if (file.size > MAX_BYTES) {
      return fail('too_large', 'El PDF pesa más de 4 MB', 413);
    }
    const data = new Uint8Array(await file.arrayBuffer());
    if (String.fromCharCode(...data.slice(0, 1024)).indexOf('%PDF') < 0) {
      return fail('not_pdf', 'No es un PDF', 415);
    }
    parsed = readStatement(
      await readPdf(
        data,
        typeof password === 'string' && password ? password : undefined
      )
    );
  } catch (error) {
    if (error instanceof PdfPasswordError) {
      return error.attempted
        ? fail('wrong_password', 'Esa clave no abre el PDF', 422)
        : fail('needs_password', 'El PDF tiene clave', 422);
    }
    if (error instanceof ReadError) {
      return fail('unrecognized', error.message, 422);
    }
    // El mensaje original puede traer datos del extracto: no se registra.
    console.error('No se pudo leer un extracto:', (error as Error)?.name);
    return fail(
      'unreadable',
      'No pude leer este PDF. Descárgalo otra vez desde el banco.',
      422
    );
  }

  try {
    const saved = await saveStatement(parsed);
    return NextResponse.json(
      {
        ...saved,
        bank: parsed.bank,
        lastFour: parsed.lastFour,
        minimumPayment: parsed.minimumPayment,
        lines: parsed.lines.length,
        matches: parsed.sumChecks.every((c) => c.matches),
        foreignSections: parsed.foreignSections,
      },
      { status: saved.replaced ? 200 : 201 }
    );
  } catch (error) {
    if (isMissingTable(error)) {
      return fail('missing_tables', 'Falta preparar la conciliación', 409);
    }
    console.error('No se pudo guardar un extracto:', (error as Error)?.message);
    return fail('not_saved', 'No se pudo guardar el extracto', 500);
  }
}
