import { type NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { ReadError, readStatement } from '@/lib/card-statements/readers';
import { readPdf, PdfPasswordError } from '@/lib/card-statements/pdf';
import { cardsOf } from '@/lib/card-statements/links';
import { loadCards, saveStatement } from '@/lib/card-statements/server';
import { totalBalanceOf } from '@/lib/card-statements/balance';
import { isMissingTable } from '@/lib/card-statements/tables';
import type { ParsedStatement } from '@/types/card-statements';

export const runtime = 'nodejs';

// Vercel corta los cuerpos de más de 4,5 MB.
const MAX_BYTES = 4 * 1024 * 1024;

const CardId = z.string().uuid().nullable();

const fail = (code: string, error: string, status: number) =>
  NextResponse.json({ code, error }, { status });

/** Recibe un PDF, lo lee, guarda sus líneas y descarta el archivo. */
export async function POST(request: NextRequest) {
  let parsed: ParsedStatement;
  let expectedCardId: string | null;
  let confirmCardId: string | null;
  try {
    const form = await request.formData();
    const expected = CardId.safeParse(form.get('expectedCardId'));
    const confirmed = CardId.safeParse(form.get('confirmCardId'));
    if (!expected.success || !confirmed.success) {
      return fail('invalid', 'Tarjeta inválida', 400);
    }
    expectedCardId = expected.data;
    confirmCardId = confirmed.data;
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
    if (expectedCardId && !confirmCardId) {
      const cards = await loadCards();
      if (!cardsOf(parsed, cards).some((t) => t.id === expectedCardId)) {
        const expectedLastFour =
          cards.find((t) => t.id === expectedCardId)?.lastFour ?? '';
        return NextResponse.json(
          {
            code: 'card_mismatch',
            error: `Este extracto es de la tarjeta ···${parsed.lastFour}, no de ···${expectedLastFour}. ¿Asociarlo a esta tarjeta?`,
            bank: parsed.bank,
            lastFour: parsed.lastFour,
            expectedLastFour,
          },
          { status: 409 }
        );
      }
    }
    const saved = await saveStatement(parsed, confirmCardId);
    return NextResponse.json(
      {
        ...saved,
        bank: parsed.bank,
        lastFour: parsed.lastFour,
        minimumPayment: parsed.minimumPayment,
        lines: parsed.lines.length,
        matches: parsed.sumChecks.every((c) => c.matches),
        foreignSections: parsed.foreignSections,
        ...totalBalanceOf(parsed),
        cutoff: parsed.cutoff,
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
