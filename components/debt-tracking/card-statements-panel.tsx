'use client';

import { useMemo, useRef, useState } from 'react';
import { Loader2, Trash2 } from 'lucide-react';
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
import { Button } from '@/components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  DropZone,
  StatementPicker,
  UploadList,
  useUploads,
  type CardMismatch,
  type UploadResult,
} from '@/components/card-statements/upload-statements';
import { useCardStatements } from '@/components/card-statements/use-card-statements';
import { useToast } from '@/hooks/use-toast';
import { shortDate } from '@/lib/card-statements/format';
import { scopeToStatement } from '@/lib/card-statements/scope';
import type {
  CardSummary,
  StatementSummary,
} from '@/lib/debt-tracking/card-limit';
import { PaymentDetail } from './payment-detail';

interface CardStatementsPanelProps {
  summary: CardSummary;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Hubo un extracto nuevo, reemplazado o eliminado: hay que recargar la tarjeta. */
  onChanged: () => void;
}

export const statementLabel = (s: StatementSummary) =>
  `Corte ${shortDate(s.cutoff, true)} · ${
    s.dueDate ? `vence ${shortDate(s.dueDate)}` : 'pago inmediato'
  }`;

/** Un extracto con su conciliación; se vuelve a leer cuando cambia `version`. */
function StatementDetail({ statement }: { statement: StatementSummary }) {
  const c = useCardStatements({
    month: statement.paymentMonth,
    year: statement.paymentYear,
  });
  const stored = c.data?.statements.find((e) => e.id === statement.id);
  const scoped = useMemo(
    () => (c.data && stored ? scopeToStatement(c.data, statement.id) : null),
    [c.data, stored, statement.id]
  );

  if (c.status === 'loading') {
    return (
      <p
        className="flex items-center gap-2 py-8 text-muted-foreground"
        role="status"
      >
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        Cargando el extracto…
      </p>
    );
  }
  if (c.status !== 'ready' || !stored || !scoped) {
    return (
      <div className="py-8 text-center" role="alert">
        <p className="font-medium">No se pudo cargar este extracto.</p>
        <Button className="mt-3 h-11" onClick={() => void c.reload()}>
          Intentar otra vez
        </Button>
      </div>
    );
  }
  return (
    <Tabs defaultValue="detail" className="space-y-4">
      <TabsList className="h-11">
        <TabsTrigger value="detail" className="h-9">
          Detalle de pago
        </TabsTrigger>
        <TabsTrigger value="budget" className="h-9">
          Gastos y presupuesto
        </TabsTrigger>
        <TabsTrigger value="audit" className="h-9">
          Auditoría
        </TabsTrigger>
      </TabsList>
      <TabsContent value="detail">
        <PaymentDetail statement={stored} lines={scoped.result.lines} />
      </TabsContent>
      <TabsContent value="budget">
        <p className="py-8 text-center text-sm text-muted-foreground">
          Muy pronto podrás relacionar este extracto con tus gastos y
          presupuesto.
        </p>
      </TabsContent>
      <TabsContent value="audit">
        <p className="py-8 text-center text-sm text-muted-foreground">
          Muy pronto podrás auditar este extracto aquí.
        </p>
      </TabsContent>
    </Tabs>
  );
}

export function CardStatementsPanel({
  summary,
  open,
  onOpenChange,
  onChanged,
}: CardStatementsPanelProps) {
  const { toast } = useToast();
  const { card, statements } = summary;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [mismatch, setMismatch] = useState<CardMismatch | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [removing, setRemoving] = useState(false);

  // Solo se recarga la tarjeta si el lote guardó algo.
  const saved = useRef(false);

  const uploads = useUploads(
    () => {
      if (!saved.current) return;
      saved.current = false;
      onChanged();
      setVersion((v) => v + 1);
    },
    {
      expectedCardId: card.id,
      onMismatch: setMismatch,
      onResult: (result: UploadResult) => {
        saved.current = true;
        setSelectedId(result.id);
        if (result.replaced) {
          toast({
            title: `Reemplazó el extracto del corte ${shortDate(result.cutoff)} y conservó tus decisiones.`,
          });
        }
      },
    }
  );

  const selected = statements.find((s) => s.id === selectedId) ?? statements[0];

  const remove = async () => {
    if (!selected) return;
    setRemoving(true);
    try {
      const res = await fetch(`/api/card-statements/${selected.id}`, {
        method: 'DELETE',
      });
      if (!res.ok) throw new Error('No se pudo eliminar el extracto.');
      setSelectedId(null);
      setVersion((v) => v + 1);
      onChanged();
    } catch (error) {
      toast({
        title: 'No se eliminó',
        description: (error as Error).message,
        variant: 'destructive',
      });
    } finally {
      setRemoving(false);
      setDeleting(false);
    }
  };

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent
          side="right"
          className="@container w-full overflow-y-auto sm:max-w-3xl"
        >
          <SheetHeader>
            <SheetTitle>
              Extractos · {card.bank_name} ···{card.last_four_digits}
            </SheetTitle>
            <SheetDescription>
              Carga el PDF de cada corte para ver cuánto se debe pagar.
            </SheetDescription>
          </SheetHeader>

          <DropZone uploads={uploads} className="mt-6 space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              {selected && (
                <>
                  <Select value={selected.id} onValueChange={setSelectedId}>
                    <SelectTrigger
                      className="h-11 w-full min-w-0 flex-1 sm:w-auto"
                      aria-label="Extracto"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {statements.map((s) => (
                        <SelectItem key={s.id} value={s.id}>
                          {statementLabel(s)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Button
                    variant="outline"
                    className="h-11 w-11 p-0"
                    aria-label="Eliminar extracto"
                    onClick={() => setDeleting(true)}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden />
                  </Button>
                </>
              )}
              <StatementPicker uploads={uploads} compact />
            </div>

            <UploadList
              uploads={uploads}
              currentMonth={null}
              onMonthChange={() => null}
            />

            {selected && !selected.sumChecksOk && (
              <p
                role="alert"
                className="rounded-lg border border-red-600/30 px-4 py-3 text-sm text-red-700 dark:text-red-400"
              >
                Este extracto no cuadra con sus totales. Revisa los valores
                contra el PDF del banco.
              </p>
            )}

            {selected ? (
              <StatementDetail
                key={`${selected.id}-${version}`}
                statement={selected}
              />
            ) : (
              <p className="py-10 text-center text-muted-foreground">
                Aún no hay extractos de esta tarjeta. Carga el PDF del banco.
              </p>
            )}
          </DropZone>
        </SheetContent>
      </Sheet>

      <AlertDialog
        open={mismatch !== null}
        onOpenChange={(isOpen) => {
          if (!isOpen && mismatch) {
            uploads.dismiss(mismatch);
            setMismatch(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Este extracto es de otra tarjeta
            </AlertDialogTitle>
            <AlertDialogDescription>
              {mismatch &&
                `Este extracto es de la tarjeta ···${mismatch.lastFour}, no de ···${mismatch.expectedLastFour}. ¿Asociarlo a esta tarjeta?`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11">Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="h-11"
              onClick={() => {
                const asked = mismatch;
                setMismatch(null);
                if (asked) void uploads.associate(asked, card.id);
              }}
            >
              Asociar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={deleting} onOpenChange={setDeleting}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar este extracto?</AlertDialogTitle>
            <AlertDialogDescription>
              Se eliminará este extracto y sus decisiones también en
              Conciliación de extractos. Los gastos no cambian.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11">Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="h-11"
              disabled={removing}
              onClick={(e) => {
                e.preventDefault();
                void remove();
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
