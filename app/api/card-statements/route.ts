import { type NextRequest, NextResponse } from 'next/server';
import { loadReconciliation } from '@/lib/card-statements/server';
import { isMissingTable } from '@/lib/card-statements/tables';
import { resolvePeriodById, resolveRequestPeriod } from '@/lib/period-resolver';

/** GET /api/card-statements[?period_id=] */
export async function GET(request: NextRequest) {
  try {
    const id = request.nextUrl.searchParams.get('period_id');
    const period = id
      ? await resolvePeriodById(id)
      : await resolveRequestPeriod(request);
    return NextResponse.json(await loadReconciliation(period));
  } catch (error) {
    if (isMissingTable(error)) {
      return NextResponse.json(
        { error: 'Falta preparar la conciliación', code: 'missing_tables' },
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
