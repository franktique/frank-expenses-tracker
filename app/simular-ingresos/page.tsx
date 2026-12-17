import Link from 'next/link';
import { ScenarioList } from '@/components/business-projections/scenario-list';
import { Button } from '@/components/ui/button';

export const metadata = {
  title: 'Proyectar Ingresos | Budget Tracker',
};

export default function IncomeProjectionsPage() {
  return (
    <div className="w-[100vw] max-w-full">
      <div className="container mx-auto max-w-5xl px-4 py-6">
        <div className="mb-6 flex items-center justify-between gap-4">
          <h1 className="text-2xl font-bold">Proyectar Ingresos</h1>
          <Button asChild data-testid="bp-new">
            <Link href="/simular-ingresos/nuevo">Nueva proyección</Link>
          </Button>
        </div>
        <ScenarioList />
      </div>
    </div>
  );
}
