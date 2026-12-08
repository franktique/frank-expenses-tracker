'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { SimulationList } from '@/components/simulation-list';
import { SimulationNavigation } from '@/components/simulation-navigation';

export default function SimularPage() {
  const router = useRouter();

  const handleSimulationSelect = (simulationId: number) => {
    router.push(`/simular/${simulationId}`);
  };

  return (
    <div className="container mx-auto space-y-6 px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
      <div className="flex justify-end">
        <Link
          href="/simular-columnar"
          className="text-sm text-primary underline-offset-4 hover:underline"
        >
          Plan columnar (multi-mes)
        </Link>
      </div>

      {/* Recent simulations navigation */}
      <SimulationNavigation showRecentList={true} maxRecentItems={5} />

      {/* Main simulation list */}
      <SimulationList onSelect={handleSimulationSelect} />
    </div>
  );
}
