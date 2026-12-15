/**
 * Migración de proyecciones de ingresos (/simular-ingresos).
 *
 * Ejecutar UNA vez por entorno (requiere sesión):
 *   curl -X POST http://localhost:3000/api/migrate-business-projections
 * Es idempotente (todo el DDL usa IF NOT EXISTS). `GET` informa el estado y
 * `DELETE` hace el rollback (scripts/rollback-business-projections.sql).
 */

import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';
import { apiError } from '@/lib/business-projections/api-errors';

const TABLE = 'business_projection_scenarios';

async function tableExists(): Promise<boolean> {
  const rows = await sql`
    SELECT to_regclass('public.business_projection_scenarios') IS NOT NULL AS exists`;
  return rows[0]?.exists === true;
}

export async function GET() {
  try {
    const migrated = await tableExists();
    return NextResponse.json({
      status: migrated ? 'migrated' : 'not_migrated',
      tables: migrated ? [TABLE] : [],
    });
  } catch (error) {
    console.error(
      'Error reading business projections migration status:',
      error
    );
    return apiError('INTERNAL_ERROR');
  }
}

export async function POST() {
  try {
    const existed = await tableExists();
    await sql`
      CREATE TABLE IF NOT EXISTS business_projection_scenarios (
        id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        name TEXT NOT NULL
          CHECK (char_length(btrim(name)) BETWEEN 1 AND 400),
        target_amount BIGINT NOT NULL
          CHECK (target_amount BETWEEN 1 AND 1000000000000),
        weeks_per_month NUMERIC(3,2) NOT NULL DEFAULT 4
          CHECK (weeks_per_month BETWEEN 1 AND 5),
        days_per_week NUMERIC(3,2) NOT NULL DEFAULT 5
          CHECK (days_per_week BETWEEN 1 AND 7),
        hours_per_day NUMERIC(4,2) NOT NULL DEFAULT 8
          CHECK (hours_per_day BETWEEN 1 AND 24),
        split_mode TEXT NOT NULL DEFAULT 'equal'
          CHECK (split_mode IN ('equal','percentage')),
        streams JSONB NOT NULL
          CHECK (jsonb_typeof(streams) = 'array' AND jsonb_array_length(streams) BETWEEN 1 AND 20),
        revision INTEGER NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`;
    await sql`
      CREATE INDEX IF NOT EXISTS idx_business_projection_scenarios_updated_at
        ON business_projection_scenarios (updated_at DESC)`;
    return NextResponse.json({ success: true, created: !existed });
  } catch (error) {
    console.error('Error running business projections migration:', error);
    return apiError('INTERNAL_ERROR');
  }
}

export async function DELETE() {
  try {
    const existed = await tableExists();
    await sql`DROP INDEX IF EXISTS idx_business_projection_scenarios_updated_at`;
    await sql`DROP TABLE IF EXISTS business_projection_scenarios`;
    return NextResponse.json({ success: true, dropped: existed });
  } catch (error) {
    console.error('Error rolling back business projections migration:', error);
    return apiError('INTERNAL_ERROR');
  }
}
