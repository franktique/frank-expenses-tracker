import { NextResponse } from 'next/server';
import {
  dropCardStatementTables,
  createCardStatementTables,
} from '@/lib/card-statements/tables';

/**
 * Tablas de la conciliación de extractos. Idempotente.
 *
 * POST   /api/migrate-card-statements
 * DELETE /api/migrate-card-statements  (rollback)
 */
export async function POST() {
  try {
    await createCardStatementTables();
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error('Migración de conciliación falló:', error);
    return NextResponse.json(
      { success: false, message: (error as Error).message },
      { status: 500 }
    );
  }
}

export async function DELETE() {
  try {
    await dropCardStatementTables();
    return NextResponse.json({ success: true, dropped: true });
  } catch (error) {
    console.error('Rollback de conciliación falló:', error);
    return NextResponse.json(
      { success: false, message: (error as Error).message },
      { status: 500 }
    );
  }
}
