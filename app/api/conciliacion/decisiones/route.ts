import { type NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { sql } from '@/lib/db';

const Decision = z.object({
  extractoId: z.string().uuid(),
  key: z.string().min(1).max(500),
  decision: z
    .enum(['correcto', 'reclamar', 'es_este', 'no_es_este'])
    .nullable(),
});

/** Marca una línea como revisada, o le quita la marca con `null`. */
export async function POST(request: NextRequest) {
  const cuerpo = Decision.safeParse(await request.json().catch(() => null));
  if (!cuerpo.success) {
    return NextResponse.json({ error: 'Datos inválidos' }, { status: 400 });
  }
  const { extractoId, key, decision } = cuerpo.data;
  try {
    if (decision === null) {
      await sql`
        DELETE FROM conciliacion_decisiones
        WHERE extracto_id = ${extractoId} AND linea_key = ${key}
      `;
    } else {
      await sql`
        INSERT INTO conciliacion_decisiones (extracto_id, linea_key, decision)
        VALUES (${extractoId}, ${key}, ${decision})
        ON CONFLICT (extracto_id, linea_key) DO UPDATE SET decision = EXCLUDED.decision
      `;
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error('Error al guardar decisión:', error);
    return NextResponse.json({ error: 'No se pudo guardar' }, { status: 500 });
  }
}
