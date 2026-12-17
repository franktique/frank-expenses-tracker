'use client';

import { useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/hooks/use-toast';
import { useBudget } from '@/context/budget-context';
import { shortDate } from '@/lib/card-statements/format';
import { statementName } from '@/lib/card-statements/links';
import { BUCKETS, bucketOf, type Bucket } from './buckets';
import { EXTRAS } from './extras';
import { Findings } from './findings';
import { UpcomingInstallments } from './upcoming-installments';
import { Summary } from './summary';
import {
  UploadList,
  useUploads,
  StatementPicker,
  DropZone,
} from './upload-statements';
import { StatementCards } from './statement-cards';
import { useCardStatements } from './use-card-statements';
import { useFindingActions } from './use-finding-actions';

export function CardStatementsView() {
  const { activePeriod, periods, categories, openPeriod } = useBudget();
  const { toast } = useToast();
  const c = useCardStatements(activePeriod?.id ?? null);
  const uploads = useUploads(() => void c.reload());

  const [bucket, setBucket] = useState<Bucket | null>(null);
  const [card, setCard] = useState<string | null>(null);
  const { actions, attempt, undo, busy, showError, dialogs } =
    useFindingActions(c, { categories, periods });

  const goToMonth = (month: number, year: number) => {
    const p = periods.find(
      (x) => Number(x.month) === month && Number(x.year) === year
    );
    return p ? (
      <Button
        key={`${year}-${month}`}
        variant="outline"
        className="h-11 hover:bg-foreground/5 hover:text-foreground"
        onClick={() => void openPeriod(p.id).catch(showError)}
      >
        Se paga en {p.name}. Ver
      </Button>
    ) : (
      <span
        key={`${year}-${month}`}
        className="text-sm text-amber-700 dark:text-amber-400"
      >
        Se paga en{' '}
        {shortDate(
          `${year}-${String(month + 1).padStart(2, '0')}-01`,
          true
        ).slice(2)}
        . Crea ese período para verlo.
      </span>
    );
  };

  const hasStatements = (c.data?.statements.length ?? 0) > 0;
  const activeCard = c.data?.statements.some((e) => e.id === card)
    ? card
    : null;
  const only = activeCard
    ? statementName(c.data!.statements.find((e) => e.id === activeCard)!)
    : bucket
      ? BUCKETS[bucket].name
      : null;
  // Al aclarar lo último de una parte, se vuelve a ver todo.
  useEffect(() => {
    if (
      bucket &&
      c.data &&
      !c.data.result.lines.some((l) => bucketOf(l) === bucket)
    )
      setBucket(null);
  }, [c.data, bucket]);

  return (
    <DropZone
      uploads={uploads}
      className="mx-auto min-h-[80vh] w-[min(72rem,calc(100vw-3rem))] max-w-full space-y-8 pb-24"
    >
      <header className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">Conciliar extractos</h1>
          <p className="text-sm text-muted-foreground">
            {activePeriod
              ? `Pagos de ${activePeriod.name}`
              : 'Abre un período para empezar'}
          </p>
        </div>
        {(hasStatements || uploads.uploads.length > 0) && (
          <StatementPicker uploads={uploads} compact />
        )}
      </header>

      {c.status === 'loading' && (
        <p
          className="flex items-center gap-2 py-16 text-muted-foreground"
          role="status"
        >
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          Cargando tus extractos…
        </p>
      )}

      {c.status === 'error' && (
        <div
          className="rounded-lg border border-foreground/10 px-6 py-12 text-center"
          role="alert"
        >
          <p className="font-medium">No se pudo cargar la conciliación.</p>
          <Button className="mt-4 h-11" onClick={() => void c.reload()}>
            Intentar otra vez
          </Button>
        </div>
      )}

      {c.status === 'missing_tables' && (
        <div className="rounded-lg border border-foreground/10 px-6 py-12 text-center">
          <p className="text-lg font-semibold">
            Es la primera vez que usas esto
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
            Hay que crear dos tablas en tu base de datos. No cambia nada de lo
            que ya tienes.
          </p>
          <Button
            className="mt-4 h-11"
            disabled={busy.has('setUp')}
            onClick={() => attempt('setUp', c.setUp)}
          >
            Crear las tablas
          </Button>
        </div>
      )}

      {c.status === 'ready' &&
        !hasStatements &&
        activePeriod &&
        !uploads.uploads.length && (
          <>
            <StatementPicker uploads={uploads} compact={false} />
            {c.data!.otherMonths.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span>Ya tienes extractos de otros meses:</span>
                {c.data!.otherMonths.map((m) => goToMonth(m.month, m.year))}
              </div>
            )}
          </>
        )}

      <UploadList
        uploads={uploads}
        currentMonth={c.data?.period ?? null}
        onMonthChange={goToMonth}
      />

      {c.status === 'ready' && hasStatements && c.data && (
        <>
          <Summary
            data={c.data}
            filter={bucket}
            onFilter={(x) => {
              setCard(null);
              setBucket(x);
              if (x && window.innerWidth < 640)
                requestAnimationFrame(() =>
                  document.getElementById('only')?.scrollIntoView()
                );
            }}
            onShowByAmount={() => {
              setCard(null);
              setBucket(null);
              requestAnimationFrame(() => {
                const x = document.getElementById('by-amount');
                x?.querySelector<HTMLElement>(
                  'button[aria-expanded="false"]'
                )?.click();
                x?.scrollIntoView();
              });
            }}
          />
          {only && (
            <div
              id="only"
              className="flex min-h-11 scroll-mt-4 items-center justify-between gap-4 rounded-lg bg-foreground/5 py-1 pl-4 pr-1"
            >
              <p className="font-medium">Viendo solo: {only}</p>
              <Button
                variant="ghost"
                className="h-11 hover:bg-foreground/5 hover:text-foreground"
                onClick={() => {
                  setCard(null);
                  setBucket(null);
                }}
              >
                Ver todo
              </Button>
            </div>
          )}
          <Findings
            data={c.data}
            card={activeCard}
            bucket={bucket}
            actions={actions}
          />
          <div className="space-y-3">
            <h2 id="cards" className="scroll-mt-4 text-lg font-semibold">
              Qué pagar en cada tarjeta
            </h2>
            <StatementCards
              data={c.data}
              categories={categories}
              filter={activeCard}
              onFilter={(id) => {
                setCard(id);
                setBucket(null);
                requestAnimationFrame(() =>
                  document
                    .getElementById('only')
                    ?.scrollIntoView({ block: 'start' })
                );
              }}
              onLink={(id, change) =>
                attempt(id, async () => {
                  const e = c.data?.statements.find((x) => x.id === id);
                  await c.link(id, change);
                  if (!e) return;
                  const before =
                    'creditCardId' in change
                      ? { creditCardId: e.creditCardId }
                      : { paymentCategoryId: e.paymentCategoryId };
                  toast({
                    title: 'Cambio guardado',
                    description: 'Volví a revisar todos los cobros.',
                    action: undo(() => c.link(id, before)),
                  });
                })
              }
              onRemove={(id) => attempt(id, () => c.remove(id))}
            />
            {EXTRAS.upcomingInstallments && (
              <UpcomingInstallments lines={c.data.result.lines} />
            )}
          </div>
        </>
      )}

      {dialogs}
    </DropZone>
  );
}
