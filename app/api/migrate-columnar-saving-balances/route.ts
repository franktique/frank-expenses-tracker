/**
 * Agrega el saldo inicial por fila de ahorro del plan columnar.
 *
 * Ejecutar después de /api/migrate-columnar-plans, con sesión iniciada:
 *   curl -b /tmp/sesion -X POST http://localhost:3000/api/migrate-columnar-saving-balances
 * Es idempotente. Rollback: scripts/rollback-columnar-saving-balances.sql
 */

import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';

export async function POST() {
  try {
    await sql`
      ALTER TABLE columnar_plan_rows
        ADD COLUMN IF NOT EXISTS initial_balance NUMERIC(15,2) NOT NULL DEFAULT 0
          CHECK (initial_balance BETWEEN -999999999999 AND 999999999999)`;
    return NextResponse.json({
      success: true,
      message:
        'Migración de saldos iniciales de ahorro del plan columnar aplicada',
    });
  } catch (error) {
    console.error('Error running columnar saving balances migration:', error);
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
        'Este endpoint solo acepta POST. Usa POST /api/migrate-columnar-saving-balances.',
    },
    { status: 405 }
  );
}
