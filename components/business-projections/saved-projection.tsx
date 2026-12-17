'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ProjectionEditor } from '@/components/business-projections/projection-editor';
import { Button } from '@/components/ui/button';
import { getScenario } from '@/lib/business-projections/api-client';
import type { ScenarioWithBreakdown } from '@/lib/business-projections/api-client';

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; scenario: ScenarioWithBreakdown }
  | { status: 'notFound' }
  | { status: 'error'; message: string };

/** Loads a saved scenario by id and hands it to the editor. */
export function SavedProjection({ id }: { id: string }) {
  const [state, setState] = useState<LoadState>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    setState({ status: 'loading' });
    void getScenario(id).then((outcome) => {
      if (!active) {
        return;
      }
      if (outcome.kind === 'ok') {
        setState({ status: 'ready', scenario: outcome.data });
      } else if (outcome.kind === 'notFound') {
        setState({ status: 'notFound' });
      } else if (outcome.kind !== 'unauthorized') {
        setState({
          status: 'error',
          message:
            outcome.kind === 'migrationNeeded'
              ? 'Falta preparar la base de datos'
              : outcome.kind === 'error'
                ? outcome.message
                : 'No se pudo cargar el escenario',
        });
      }
    });
    return () => {
      active = false;
    };
  }, [id]);

  if (state.status === 'loading') {
    return (
      <p role="status" className="text-muted-foreground">
        Cargando escenario…
      </p>
    );
  }
  if (state.status === 'ready') {
    return <ProjectionEditor initialScenario={state.scenario} />;
  }
  return (
    <div data-testid="bp-not-found" className="space-y-3">
      <p role="alert">
        {state.status === 'notFound'
          ? 'Este escenario no existe o fue eliminado'
          : state.message}
      </p>
      <Button asChild variant="outline">
        <Link href="/simular-ingresos">Volver a mis escenarios</Link>
      </Button>
    </div>
  );
}
