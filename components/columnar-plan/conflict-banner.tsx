'use client';

import { AlertTriangle } from 'lucide-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';

export function ConflictBanner({ onReload }: { onReload: () => void }) {
  return (
    <Alert data-testid="conflict-banner" className="flex items-center gap-3">
      <AlertTriangle className="h-4 w-4" />
      <AlertDescription className="flex flex-1 flex-wrap items-center justify-between gap-2">
        <span>
          Este plan cambió en otra pestaña o ventana. Recarga para ver los
          últimos datos.
        </span>
        <Button size="sm" variant="outline" onClick={onReload}>
          Recargar
        </Button>
      </AlertDescription>
    </Alert>
  );
}
