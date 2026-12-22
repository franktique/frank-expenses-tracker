/**
 * Permite montos negativos en las celdas del plan columnar (retiros de ahorro).
 *
 * Ejecutar después de /api/migrate-columnar-plans, con sesión iniciada:
 *   curl -b /tmp/sesion -X POST http://localhost:3000/api/migrate-columnar-saving-withdrawals
 * Es idempotente. Rollback: scripts/rollback-columnar-saving-withdrawals.sql
 */

import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';

export async function POST() {
  try {
    // Una sola sentencia: la tabla nunca queda sin CHECK.
    await sql`
      ALTER TABLE columnar_plan_cells
        DROP CONSTRAINT IF EXISTS columnar_plan_cells_amount_check,
        ADD CONSTRAINT columnar_plan_cells_amount_check
          CHECK (amount <> 0 AND amount BETWEEN -999999999999 AND 999999999999)`;
    return NextResponse.json({
      success: true,
      message: 'Migración de retiros de ahorro del plan columnar aplicada',
    });
  } catch (error) {
    console.error(
      'Error running columnar saving withdrawals migration:',
      error
    );
    return NextResponse.json(
      {
        success: false,
        error: error instanceof Error ? error.message : 'Migration failed',
      },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json(
    {
      success: false,
      error:
        'Este endpoint solo acepta POST. Usa POST /api/migrate-columnar-saving-withdrawals.',
    },
    { status: 405 }
  );
}
