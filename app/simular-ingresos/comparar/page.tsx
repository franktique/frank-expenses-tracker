import Link from 'next/link';
import { ComparisonView } from '@/components/business-projections/comparison-view';

export const metadata = {
  title: 'Comparar proyecciones | Budget Tracker',
};

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

export default async function CompareIncomeProjectionsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = await searchParams;
  const ids = (first(query.ids) ?? '').split(',').filter(Boolean);
  const referenceId = first(query.ref) || undefined;
  return (
    <div className="w-[100vw] max-w-full">
      <div className="container mx-auto max-w-6xl px-4 py-6">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-2xl font-bold">Comparar proyecciones</h1>
          <Link
            href="/simular-ingresos"
            className="text-sm text-muted-foreground hover:underline"
          >
            Volver a mis escenarios
          </Link>
        </div>
        <ComparisonView ids={ids} referenceId={referenceId} />
      </div>
    </div>
  );
}
