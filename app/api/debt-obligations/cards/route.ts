import { NextResponse } from 'next/server';
import { loadCardSummaries } from '@/lib/debt-tracking/card-summaries';
import { isMissingLimitColumn } from '@/lib/credit-cards/missing-limit-column';
import { isMissingTable } from '@/lib/card-statements/tables';

export async function GET() {
  try {
    return NextResponse.json({ cards: await loadCardSummaries() });
  } catch (error) {
    if (isMissingLimitColumn(error) || isMissingTable(error)) {
      return NextResponse.json(
        {
          code: 'missing_migration',
          error: 'Falta preparar el cupo y los extractos.',
        },
        { status: 409 }
      );
    }
    console.error('Error loading card summaries:', error);
    return NextResponse.json(
      { code: 'load_failed', error: 'No se pudieron cargar las tarjetas.' },
      { status: 500 }
    );
  }
}
