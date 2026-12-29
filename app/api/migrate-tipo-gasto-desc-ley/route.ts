import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';

// Allows 'DL' (Desc ley) in categories.tipo_gasto. Safe to run repeatedly.
export async function POST() {
  try {
    // A single statement, so the column is never left without its constraint.
    await sql`
      ALTER TABLE categories
      DROP CONSTRAINT IF EXISTS check_valid_tipo_gasto,
      ADD CONSTRAINT check_valid_tipo_gasto
      CHECK (tipo_gasto IN ('F', 'V', 'SF', 'E', 'DL'))
    `;

    return NextResponse.json({
      success: true,
      message: 'Constraint updated successfully',
    });
  } catch (error) {
    console.error('Migration failed:', error);
    return NextResponse.json(
      {
        success: false,
        message: 'Migration failed: ' + (error as Error).message,
      },
      { status: 500 }
    );
  }
}
