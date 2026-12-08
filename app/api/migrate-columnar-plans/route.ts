/**
 * Migración del plan columnar (/simular-columnar).
 *
 * Ejecutar UNA vez por entorno:
 *   curl -X POST http://localhost:3000/api/migrate-columnar-plans
 * Luego verificar que existen `columnar_plans`, `columnar_plan_subgroups`,
 * `columnar_plan_rows` y `columnar_plan_cells`, y volver a ejecutarla para
 * comprobar que es idempotente (todo el DDL usa IF NOT EXISTS).
 * Rollback: scripts/rollback-columnar-plans.sql
 */

import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';

const TABLES = [
  'columnar_plans',
  'columnar_plan_subgroups',
  'columnar_plan_rows',
  'columnar_plan_cells',
];

export async function POST() {
  try {
    await sql`
      CREATE TABLE IF NOT EXISTS columnar_plans (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name VARCHAR(80) NOT NULL,
        name_normalized VARCHAR(80) NOT NULL,
        start_month_key INTEGER NOT NULL,
        month_count SMALLINT NOT NULL CHECK (month_count BETWEEN 1 AND 120),
        initial_balance NUMERIC(15,2) NOT NULL DEFAULT 0
          CHECK (initial_balance BETWEEN -999999999999 AND 999999999999),
        view_state JSONB NOT NULL DEFAULT '{}',
        revision INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE (name_normalized)
      )`;
    await sql`
      CREATE INDEX IF NOT EXISTS idx_columnar_plans_updated_at
        ON columnar_plans (updated_at DESC)`;
    await sql`
      CREATE TABLE IF NOT EXISTS columnar_plan_subgroups (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        plan_id UUID NOT NULL REFERENCES columnar_plans(id) ON DELETE CASCADE,
        name VARCHAR(60) NOT NULL,
        name_normalized VARCHAR(60) NOT NULL,
        display_order INTEGER NOT NULL DEFAULT 0,
        UNIQUE (plan_id, name_normalized)
      )`;
    await sql`
      CREATE TABLE IF NOT EXISTS columnar_plan_rows (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        plan_id UUID NOT NULL REFERENCES columnar_plans(id) ON DELETE CASCADE,
        section VARCHAR(10) NOT NULL
          CHECK (section IN ('income','expense','saving')),
        name VARCHAR(255) NOT NULL,
        name_normalized VARCHAR(255) NOT NULL,
        category_id UUID NULL REFERENCES categories(id) ON DELETE SET NULL,
        subgroup_id UUID NULL
          REFERENCES columnar_plan_subgroups(id) ON DELETE SET NULL,
        display_order INTEGER NOT NULL DEFAULT 0,
        is_hidden BOOLEAN NOT NULL DEFAULT false,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        CHECK (
          section = 'expense' OR (category_id IS NULL AND subgroup_id IS NULL)
        )
      )`;
    await sql`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_columnar_plan_rows_section_name
        ON columnar_plan_rows (plan_id, section, name_normalized)
        WHERE section IN ('income','saving')`;
    await sql`
      CREATE UNIQUE INDEX IF NOT EXISTS uq_columnar_plan_rows_category
        ON columnar_plan_rows (plan_id, category_id)
        WHERE category_id IS NOT NULL`;
    await sql`
      CREATE INDEX IF NOT EXISTS idx_columnar_plan_rows_order
        ON columnar_plan_rows (plan_id, section, display_order)`;
    await sql`
      CREATE TABLE IF NOT EXISTS columnar_plan_cells (
        row_id UUID NOT NULL
          REFERENCES columnar_plan_rows(id) ON DELETE CASCADE,
        month_key INTEGER NOT NULL,
        amount NUMERIC(15,2) NOT NULL
          CHECK (amount > 0 AND amount <= 999999999999),
        PRIMARY KEY (row_id, month_key)
      )`;

    return NextResponse.json({
      success: true,
      message: 'Migración del plan columnar aplicada',
      tables: TABLES,
    });
  } catch (error) {
    console.error('Error running columnar plans migration:', error);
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
        'Este endpoint solo acepta POST. Usa POST /api/migrate-columnar-plans.',
    },
    { status: 405 }
  );
}
