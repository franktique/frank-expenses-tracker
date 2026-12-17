import { type NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { sql } from '@/lib/db';
import { isMissingTable } from '@/lib/card-statements/tables';

const FIX_TYPES = [
  'move_card',
  'to_credit',
  'amount',
  'register',
  'delete_duplicate',
] as const;

const statementId = z.string().uuid('El extracto no es válido');
const key = z
  .string({ required_error: 'La línea es obligatoria' })
  .min(1, 'La línea es obligatoria')
  .max(500, 'La línea es demasiado larga');

const Fix = z.object({
  statementId,
  key,
  fixType: z.enum(FIX_TYPES, {
    errorMap: () => ({ message: 'El tipo de arreglo no es válido' }),
  }),
  expenseId: z.string().uuid('El gasto no es válido').nullish(),
  before: z.record(z.unknown()).nullish(),
});

const Unfix = z.object({ statementId, key });

const invalid = (error: z.ZodError) =>
  NextResponse.json(
    {
      code: 'invalid',
      error: 'Datos inválidos',
      details: error.flatten().fieldErrors,
    },
    { status: 400 }
  );

const notSaved = (error: unknown) => {
  if (isMissingTable(error)) {
    return NextResponse.json(
      { code: 'missing_tables', error: 'Falta preparar la conciliación' },
      { status: 409 }
    );
  }
  console.error('Error al guardar el arreglo:', error);
  return NextResponse.json(
    { code: 'not_saved', error: 'No se pudo guardar' },
    { status: 500 }
  );
};

/** Anota que la app ya aplicó un arreglo a una línea del extracto. */
export async function POST(request: NextRequest) {
  const body = Fix.safeParse(await request.json().catch(() => null));
  if (!body.success) return invalid(body.error);
  const { statementId, key, fixType, expenseId, before } = body.data;
  try {
    const found = await sql`
      SELECT id FROM card_statements WHERE id = ${statementId}
    `;
    if (found.length === 0) {
      return NextResponse.json(
        { code: 'statement_not_found', error: 'Extracto no encontrado' },
        { status: 404 }
      );
    }
    await sql`
      INSERT INTO card_statement_fixes (statement_id, line_key, fix_type, expense_id, before)
      VALUES (${statementId}, ${key}, ${fixType}, ${expenseId ?? null}, ${before ? JSON.stringify(before) : null}::jsonb)
      ON CONFLICT (statement_id, line_key) DO UPDATE SET
        fix_type = EXCLUDED.fix_type,
        expense_id = EXCLUDED.expense_id,
        before = EXCLUDED.before
    `;
    return NextResponse.json({ ok: true });
  } catch (error) {
    return notSaved(error);
  }
}

/** Quita el arreglo anotado de una línea. Repetirlo no falla. */
export async function DELETE(request: NextRequest) {
  const body = Unfix.safeParse(await request.json().catch(() => null));
  if (!body.success) return invalid(body.error);
  const { statementId, key } = body.data;
  try {
    await sql`
      DELETE FROM card_statement_fixes
      WHERE statement_id = ${statementId} AND line_key = ${key}
    `;
    return NextResponse.json({ ok: true });
  } catch (error) {
    return notSaved(error);
  }
}
