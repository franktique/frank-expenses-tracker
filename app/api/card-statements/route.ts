import { type NextRequest, NextResponse } from 'next/server';
import {
  findPeriodByMonth,
  loadMonthReconciliation,
  loadReconciliation,
} from '@/lib/card-statements/server';
import { isMissingTable } from '@/lib/card-statements/tables';
import { resolvePeriodById, resolveRequestPeriod } from '@/lib/period-resolver';

/** GET /api/card-statements[?period_id=|?month=&year=] */
export async function GET(request: NextRequest) {
  try {
    const monthParam = request.nextUrl.searchParams.get('month');
    const yearParam = request.nextUrl.searchParams.get('year');
    if (monthParam !== null || yearParam !== null) {
      const month = Number(monthParam);
      const year = Number(yearParam);
      if (
        monthParam === null ||
        yearParam === null ||
        !Number.isInteger(month) ||
        !Number.isInteger(year) ||
        month < 0 ||
        month > 11
      ) {
        return NextResponse.json(
          { code: 'invalid', error: 'Mes o año inválido' },
          { status: 400 }
        );
      }
      const period = await findPeriodByMonth(month, year);
      return NextResponse.json(
        await loadMonthReconciliation({ month, year }, period)
      );
    }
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
