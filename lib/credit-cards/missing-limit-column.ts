import { NextResponse } from 'next/server';

/** Postgres 42703: la columna `credit_limit` todavía no existe. */
export function isMissingLimitColumn(error: unknown): boolean {
  const e = error as { code?: string; message?: string };
  return (
    e?.code === '42703' ||
    /column "?credit_limit"? .*does not exist/.test(e?.message ?? '')
  );
}

/** Respuesta cuando se intenta guardar un cupo sin haber corrido la migración. */
export function missingMigrationResponse() {
  return NextResponse.json(
    {
      code: 'missing_migration',
      error: 'Falta preparar el cupo y los extractos.',
    },
    { status: 409 }
  );
}
