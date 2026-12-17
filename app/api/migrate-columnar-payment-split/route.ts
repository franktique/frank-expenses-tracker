/**
 * Migración Débito/Crédito del plan columnar (/simular-columnar).
 *
 * Ejecutar después de /api/migrate-columnar-plans:
 *   curl -X POST http://localhost:3000/api/migrate-columnar-payment-split
 * Es idempotente. Rollback: scripts/rollback-columnar-payment-split.sql
 */

import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';

export async function POST() {
  try {
    await sql`
      ALTER TABLE columnar_plan_cells
        ADD COLUMN IF NOT EXISTS payment_type VARCHAR(6) NOT NULL DEFAULT 'debit'`;
    await sql`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'columnar_plan_cells_payment_type_check'
            AND conrelid = 'columnar_plan_cells'::regclass
        ) THEN
          ALTER TABLE columnar_plan_cells
            ADD CONSTRAINT columnar_plan_cells_payment_type_check
            CHECK (payment_type IN ('debit','credit'));
        END IF;
      END $$`;
    await sql`
      DO $$
      DECLARE
        pk_columns TEXT[];
        pk_name TEXT;
      BEGIN
        SELECT c.conname,
               array_agg(a.attname::text ORDER BY a.attname::text)
          INTO pk_name, pk_columns
        FROM pg_constraint c
        JOIN pg_attribute a
          ON a.attrelid = c.conrelid AND a.attnum = ANY (c.conkey)
        WHERE c.conrelid = 'columnar_plan_cells'::regclass AND c.contype = 'p'
        GROUP BY c.conname;

        IF pk_columns IS DISTINCT FROM
           ARRAY['month_key','payment_type','row_id'] THEN
          IF pk_name IS NOT NULL THEN
            EXECUTE format(
              'ALTER TABLE columnar_plan_cells DROP CONSTRAINT %I', pk_name
            );
          END IF;
          ALTER TABLE columnar_plan_cells
            ADD CONSTRAINT columnar_plan_cells_pkey
            PRIMARY KEY (row_id, month_key, payment_type);
        END IF;
      END $$`;

    const counts = await sql`
      SELECT payment_type, COUNT(*)::int AS total
      FROM columnar_plan_cells
      GROUP BY payment_type`;
    const cells = { debit: 0, credit: 0 };
    for (const row of counts) {
      if (row.payment_type === 'debit' || row.payment_type === 'credit') {
        cells[row.payment_type as 'debit' | 'credit'] = Number(row.total);
      }
    }

    return NextResponse.json({
      success: true,
      message: 'Migración Débito/Crédito del plan columnar aplicada',
      cells,
    });
  } catch (error) {
    console.error('Error running columnar payment split migration:', error);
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
        'Este endpoint solo acepta POST. Usa POST /api/migrate-columnar-payment-split.',
    },
    { status: 405 }
  );
}
