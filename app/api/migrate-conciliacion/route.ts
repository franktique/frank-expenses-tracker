import { NextResponse } from 'next/server';
import {
  borrarTablasConciliacion,
  crearTablasConciliacion,
} from '@/lib/conciliacion/tablas';

/**
 * Tablas de la conciliación de extractos. Idempotente.
 *
 * POST   /api/migrate-conciliacion
 * DELETE /api/migrate-conciliacion  (rollback)
 */
export async function POST() {
  try {
    await crearTablasConciliacion();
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
    await borrarTablasConciliacion();
    return NextResponse.json({ success: true, dropped: true });
  } catch (error) {
    console.error('Rollback de conciliación falló:', error);
    return NextResponse.json(
      { success: false, message: (error as Error).message },
      { status: 500 }
    );
  }
}
