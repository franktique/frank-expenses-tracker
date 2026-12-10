import { type NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { sql } from '@/lib/db';

const Decision = z.object({
  statementId: z.string().uuid(),
  key: z.string().min(1).max(500),
  decision: z.enum(['correct', 'disputed', 'is_match', 'not_match']).nullable(),
});

/** Marca una línea como revisada, o le quita la marca con `null`. */
export async function POST(request: NextRequest) {
  const body = Decision.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 });
  }
  const { statementId, key, decision } = body.data;
  try {
    if (decision === null) {
      await sql`
        DELETE FROM card_statement_decisions
        WHERE statement_id = ${statementId} AND line_key = ${key}
      `;
    } else {
      await sql`
        INSERT INTO card_statement_decisions (statement_id, line_key, decision)
        VALUES (${statementId}, ${key}, ${decision})
        ON CONFLICT (statement_id, line_key) DO UPDATE SET decision = EXCLUDED.decision
      `;
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Error al guardar decisión:', error);
    return NextResponse.json({ error: 'No se pudo guardar' }, { status: 500 });
  }
}
