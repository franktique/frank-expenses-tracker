import { type NextRequest, NextResponse } from 'next/server';
import { cargarConciliacion } from '@/lib/conciliacion/servidor';
import { faltaTabla } from '@/lib/conciliacion/tablas';
import { resolvePeriodById, resolveRequestPeriod } from '@/lib/period-resolver';

/** GET /api/conciliacion[?period_id=] */
export async function GET(request: NextRequest) {
  try {
    const id = request.nextUrl.searchParams.get('period_id');
    const periodo = id
      ? await resolvePeriodById(id)
      : await resolveRequestPeriod(request);
    return NextResponse.json(await cargarConciliacion(periodo));
  } catch (error) {
    if (faltaTabla(error)) {
      return NextResponse.json(
        { error: 'Falta preparar la conciliación', codigo: 'sin_tablas' },
        { status: 409 }
      );
    }
    console.error('Error en la conciliación:', error);
    return NextResponse.json(
      { error: 'No se pudo cargar la conciliación' },
      { status: 500 }
    );
  }
}
