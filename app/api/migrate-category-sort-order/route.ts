import { NextResponse } from 'next/server';
import { sql } from '@/lib/db';

// Adds categories.sort_order (50 for existing rows). Safe to run repeatedly.
export async function POST() {
  try {
    await sql`
      ALTER TABLE categories
        ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 50
          CHECK (sort_order BETWEEN 0 AND 999)
    `;

    return NextResponse.json({
      success: true,
      message: 'Migración del orden de categorías aplicada',
    });
  } catch (error) {
    console.error('Error running category sort order migration:', error);
    return NextResponse.json(
      { success: false, error: (error as Error).message },
      { status: 500 }
    );
  }
}
