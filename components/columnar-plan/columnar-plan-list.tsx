'use client';

import { useState } from 'react';
import Link from 'next/link';
import { CalendarRange, Copy, GitBranch, Pencil, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  ApiError,
  deletePlan,
  duplicatePlan,
  renamePlan,
} from '@/lib/columnar-plan/api-client';
import { formatMonthLabel } from '@/lib/columnar-plan/months';
import { proposeCopyName, validateName } from '@/lib/columnar-plan/names';
import type { ColumnarPlanSummary } from '@/types/columnar-plan';

export function formatPlanRange(plan: ColumnarPlanSummary): string {
  const first = formatMonthLabel(plan.startMonthKey);
  const last = formatMonthLabel(plan.startMonthKey + plan.monthCount - 1);
  return `${first} – ${last}`;
}

function formatUpdated(iso: string): string {
  const date = new Date(iso);
  return Number.isNaN(date.getTime())
    ? ''
    : date.toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' });
}

const NAME_ERRORS = {
  empty: 'El nombre es obligatorio',
  too_long: 'El nombre no puede superar 80 caracteres',
} as const;

type Action =
  | { type: 'rename'; plan: ColumnarPlanSummary }
  | { type: 'scenario'; plan: ColumnarPlanSummary }
  | { type: 'delete'; plan: ColumnarPlanSummary }
  | null;

function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : 'No se pudo completar';
}

export function ColumnarPlanList({
  plans,
  onCreate,
  onChanged,
  onOpenPlan,
}: {
  plans: ColumnarPlanSummary[];
  onCreate: () => void;
  /** Recarga la lista tras renombrar, duplicar o eliminar. */
  onChanged?: () => void;
  /** Se llama con el id de la copia creada con "Crear escenario". */
  onOpenPlan?: (id: string) => void;
}) {
  const [action, setAction] = useState<Action>(null);
  const [text, setText] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [rowError, setRowError] = useState<string | null>(null);

  const close = () => {
    setAction(null);
    setFieldError(null);
    setBusy(false);
  };

  const run = async (fn: () => Promise<void>, inField: boolean) => {
    setBusy(true);
    try {
      await fn();
      close();
      onChanged?.();
    } catch (error) {
      setBusy(false);
      if (inField) setFieldError(errorMessage(error));
      else {
        close();
        setRowError(errorMessage(error));
      }
    }
  };

  const openNamed = (
    type: 'rename' | 'scenario',
    plan: ColumnarPlanSummary
  ) => {
    setRowError(null);
    setFieldError(null);
    setText(
      type === 'rename'
        ? plan.name
        : proposeCopyName(
            plan.name,
            plans.map((p) => p.name)
          )
    );
    setAction({ type, plan });
  };

  const submitNamed = () => {
    if (!action || action.type === 'delete') return;
    const valid = validateName('plan', text);
    if (!valid.ok) {
      setFieldError(NAME_ERRORS[valid.reason]);
      return;
    }
    const { plan } = action;
    if (action.type === 'rename') {
      void run(() => renamePlan(plan.id, valid.name), true);
    } else {
      void run(async () => {
        const res = await duplicatePlan(plan.id, valid.name);
        onOpenPlan?.(res.plan.id);
      }, true);
    }
  };

  if (plans.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
          <CalendarRange className="h-10 w-10 text-muted-foreground" />
          <p className="font-medium">Aún no tienes planes columnares</p>
          <p className="max-w-md text-sm text-muted-foreground">
            Un plan columnar te deja proyectar ingresos, gastos y ahorros mes a
            mes (un año o más) y ver el saldo acumulado en una sola tabla.
          </p>
          <Button onClick={onCreate}>Crear plan</Button>
        </CardContent>
      </Card>
    );
  }

  const named = action && action.type !== 'delete' ? action : null;
  const isRename = named?.type === 'rename';
  const label = isRename ? 'Nombre del plan' : 'Nombre del escenario';

  return (
    <>
      {rowError && (
        <p role="status" className="mb-2 text-sm text-destructive">
          {rowError}
        </p>
      )}
      <ul className="space-y-2">
        {plans.map((plan) => (
          <li key={plan.id}>
            <Card>
              <CardContent className="flex flex-wrap items-center justify-between gap-3 py-4">
                <div>
                  <p className="font-medium">{plan.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {formatPlanRange(plan)}
                    {formatUpdated(plan.updatedAt) &&
                      ` · Modificado ${formatUpdated(plan.updatedAt)}`}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Renombrar ${plan.name}`}
                    onClick={() => openNamed('rename', plan)}
                  >
                    <Pencil className="mr-1 h-4 w-4" />
                    Renombrar
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Duplicar ${plan.name}`}
                    disabled={busy}
                    onClick={() => {
                      setRowError(null);
                      void run(async () => {
                        await duplicatePlan(plan.id, undefined);
                      }, false);
                    }}
                  >
                    <Copy className="mr-1 h-4 w-4" />
                    Duplicar
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Crear escenario de ${plan.name}`}
                    onClick={() => openNamed('scenario', plan)}
                  >
                    <GitBranch className="mr-1 h-4 w-4" />
                    Crear escenario
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Eliminar ${plan.name}`}
                    onClick={() => {
                      setRowError(null);
                      setAction({ type: 'delete', plan });
                    }}
                  >
                    <Trash2 className="mr-1 h-4 w-4" />
                    Eliminar
                  </Button>
                  <Button asChild variant="outline" size="sm">
                    <Link href={`/simular-columnar/${plan.id}`}>Abrir</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </li>
        ))}
      </ul>

      <Dialog open={named !== null} onOpenChange={(o) => !o && close()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {isRename
                ? `Renombrar ${named?.plan.name ?? ''}`
                : `Crear escenario de ${named?.plan.name ?? ''}`}
            </DialogTitle>
            <DialogDescription>
              {isRename
                ? 'El nombre debe ser único entre tus planes.'
                : 'Crea una copia independiente para probar otro escenario.'}
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              submitNamed();
            }}
          >
            <Label htmlFor="plan-list-name">{label}</Label>
            <Input
              id="plan-list-name"
              value={text}
              aria-invalid={fieldError ? true : undefined}
              onChange={(e) => {
                setText(e.target.value);
                setFieldError(null);
              }}
            />
            {fieldError && (
              <p role="alert" className="text-xs text-destructive">
                {fieldError}
              </p>
            )}
          </form>
          <DialogFooter>
            <Button variant="outline" onClick={close}>
              Cancelar
            </Button>
            <Button disabled={busy} onClick={submitNamed}>
              {isRename ? 'Guardar' : 'Crear escenario'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={action?.type === 'delete'}
        onOpenChange={(o) => !o && close()}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Eliminar {action?.plan.name ?? ''}
            </AlertDialogTitle>
            <AlertDialogDescription>
              Se eliminará el plan con todos sus meses, filas y valores. Esta
              acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (action?.type !== 'delete') return;
                const { plan } = action;
                void run(async () => {
                  await deletePlan(plan.id);
                }, false);
              }}
            >
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
