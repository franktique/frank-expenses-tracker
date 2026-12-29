'use client';

import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';

type LoadStateProps =
  | { status: 'loading' }
  | { status: 'error'; onRetry: () => void };

export function LoadState(props: LoadStateProps) {
  if (props.status === 'error') {
    return (
      <div className="flex flex-col items-start gap-3 rounded-md border p-4">
        <p role="alert">No se pudieron cargar los gastos</p>
        <Button
          variant="outline"
          className="hover:bg-muted hover:text-foreground"
          onClick={props.onRetry}
        >
          Reintentar
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <p role="status" className="text-sm text-muted-foreground">
        Cargando gastos…
      </p>
      <div aria-hidden="true" className="space-y-2">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    </div>
  );
}
