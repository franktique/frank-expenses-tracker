import Link from 'next/link';
import { SavedProjection } from '@/components/business-projections/saved-projection';

export const metadata = {
  title: 'Proyección de ingresos | Budget Tracker',
};

export default async function SavedIncomeProjectionPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return (
    <div className="w-[100vw] max-w-full">
      <div className="container mx-auto max-w-5xl px-4 py-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-bold">Proyección de ingresos</h1>
          <Link
            href="/simular-ingresos"
            className="text-sm text-muted-foreground hover:underline"
          >
            Volver a mis escenarios
          </Link>
        </div>
        <SavedProjection id={id} />
      </div>
    </div>
  );
}
