'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ColumnarPlanList } from '@/components/columnar-plan/columnar-plan-list';
import { CreatePlanDialog } from '@/components/columnar-plan/create-plan-dialog';
import { fetchPlans } from '@/lib/columnar-plan/api-client';
import type { ColumnarPlanSummary } from '@/types/columnar-plan';

export default function SimularColumnarPage() {
  const router = useRouter();
  const [plans, setPlans] = useState<ColumnarPlanSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    try {
      setPlans(await fetchPlans());
      setError(null);
    } catch {
      setError('No se pudieron cargar los planes');
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="container mx-auto space-y-6 px-4 py-4 sm:px-6 sm:py-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Plan columnar</h1>
          <p className="text-sm text-muted-foreground">
            Simula ingresos, gastos y ahorros mes a mes.
          </p>
        </div>
        {plans && plans.length > 0 && (
          <Button onClick={() => setCreating(true)}>
            <Plus className="mr-1 h-4 w-4" />
            Crear plan
          </Button>
        )}
      </div>

      {error ? (
        <div className="space-y-2">
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
          <Button variant="outline" size="sm" onClick={load}>
            Reintentar
          </Button>
        </div>
      ) : plans === null ? (
        <Skeleton className="h-24 w-full" />
      ) : (
        <ColumnarPlanList
          plans={plans}
          onCreate={() => setCreating(true)}
          onChanged={load}
          onOpenPlan={(id) => router.push(`/simular-columnar/${id}`)}
        />
      )}

      <CreatePlanDialog
        open={creating}
        onOpenChange={setCreating}
        onCreated={(id) => router.push(`/simular-columnar/${id}`)}
      />
    </div>
  );
}
