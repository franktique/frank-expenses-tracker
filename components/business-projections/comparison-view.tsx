'use client';

import { ChevronDown } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useIsMobile } from '@/hooks/use-mobile';
import { compareScenarios } from '@/lib/business-projections/api-client';
import type {
  ComparedScenario,
  ComparedPeriod,
  Comparison,
  Difference,
} from '@/lib/business-projections/compare';
import {
  formatDecimal,
  formatPesos,
} from '@/lib/business-projections/number-format';

const LIST_PATH = '/simular-ingresos';
const COMPARE_MIN = 2;
const COMPARE_MAX = 4;

const ROWS: Array<{ period: ComparedPeriod; label: string }> = [
  { period: 'target', label: 'Meta' },
  { period: 'monthly', label: 'Mensual' },
  { period: 'weekly', label: 'Semanal' },
  { period: 'daily', label: 'Diario' },
  { period: 'hourly', label: 'Por hora' },
];

function amount(value: number | null): string {
  return value === null ? '—' : formatPesos(value);
}

function valueOf(scenario: ComparedScenario, period: ComparedPeriod) {
  return period === 'target' ? scenario.targetAmount : scenario.totals[period];
}

function sign(value: number): string {
  if (value > 0) {
    return '+';
  }
  return value < 0 ? '−' : '';
}

/** "+$ 2.500.000 (+100 %)" / "−$ 62.500 (−50 %)"; zero carries no sign. */
export function formatDifference({ pesos, percent }: Difference): string {
  const percentText = formatDecimal(Math.round(Math.abs(percent) * 100));
  return `${sign(pesos)}${formatPesos(Math.abs(pesos))} (${sign(percent)}${percentText} %)`;
}

function StreamsList({
  scenario,
  testId,
}: {
  scenario: ComparedScenario;
  testId: string;
}) {
  return (
    <ul data-testid={testId} className="space-y-2 text-sm">
      {scenario.streams.map((stream, index) => (
        <li key={`${stream.name}-${index}`} className="rounded border p-2">
          <p className="font-medium">{stream.name}</p>
          <p className="text-muted-foreground">
            {`Mensual ${amount(stream.monthly)} · Semanal ${amount(stream.weekly)} · Diario ${amount(stream.daily)} · Hora ${amount(stream.hourly)}`}
          </p>
        </li>
      ))}
    </ul>
  );
}

function ScenarioCard({
  scenario,
  collapsible,
}: {
  scenario: ComparedScenario;
  collapsible: boolean;
}) {
  const { id } = scenario;
  return (
    <section
      data-testid={`bp-cmp-${id}`}
      aria-label={scenario.name}
      className="min-w-0 space-y-3 rounded-lg border p-4"
    >
      <header className="space-y-1">
        <h2 className="break-words font-semibold">
          <Link href={`${LIST_PATH}/${id}`} className="hover:underline">
            {scenario.name}
          </Link>
        </h2>
        {scenario.isReference ? (
          <p
            data-testid={`bp-cmp-${id}-reference`}
            className="text-xs font-medium uppercase text-muted-foreground"
          >
            Referencia
          </p>
        ) : null}
      </header>

      <dl className="space-y-2 text-sm">
        {ROWS.map(({ period, label }) => (
          <div key={period}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="flex flex-wrap items-baseline gap-x-2">
              <span
                data-testid={`bp-cmp-${id}-${period}`}
                className="font-medium"
              >
                {amount(valueOf(scenario, period))}
              </span>
              {scenario.differences ? (
                <span
                  data-testid={`bp-cmp-${id}-diff-${period}`}
                  className={
                    scenario.differences[period].pesos < 0
                      ? 'text-red-700 dark:text-red-400'
                      : 'text-green-700 dark:text-green-400'
                  }
                >
                  {formatDifference(scenario.differences[period])}
                </span>
              ) : null}
            </dd>
          </div>
        ))}
      </dl>

      {collapsible ? (
        <Collapsible>
          <CollapsibleTrigger asChild>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid={`bp-cmp-${id}-streams-toggle`}
              className="w-full justify-between"
            >
              {`Flujos (${scenario.streams.length})`}
              <ChevronDown className="h-4 w-4" aria-hidden="true" />
            </Button>
          </CollapsibleTrigger>
          <CollapsibleContent className="pt-2">
            <StreamsList scenario={scenario} testId={`bp-cmp-${id}-streams`} />
          </CollapsibleContent>
        </Collapsible>
      ) : (
        <div className="space-y-2">
          <h3 className="text-sm font-medium">Flujos</h3>
          <StreamsList scenario={scenario} testId={`bp-cmp-${id}-streams`} />
        </div>
      )}
    </section>
  );
}

interface ComparisonViewProps {
  ids: string[];
  referenceId?: string;
}

type ViewState =
  | { status: 'loading' }
  | { status: 'ready'; comparison: Comparison }
  | { status: 'missing' }
  | { status: 'error'; message: string };

export function ComparisonView({ ids, referenceId }: ComparisonViewProps) {
  const router = useRouter();
  const narrow = useIsMobile();
  const [state, setState] = useState<ViewState>({ status: 'loading' });
  const idsKey = ids.join(',');
  const validCount = ids.length >= COMPARE_MIN && ids.length <= COMPARE_MAX;

  useEffect(() => {
    if (!validCount) {
      return undefined;
    }
    let active = true;
    setState({ status: 'loading' });
    void compareScenarios(idsKey.split(','), referenceId).then((outcome) => {
      if (!active) {
        return;
      }
      if (outcome.kind === 'ok') {
        setState({ status: 'ready', comparison: outcome.data });
      } else if (outcome.kind === 'notFound') {
        setState({ status: 'missing' });
      } else if (outcome.kind !== 'unauthorized') {
        setState({
          status: 'error',
          message:
            outcome.kind === 'error'
              ? outcome.message
              : 'No se pudo cargar la comparación',
        });
      }
    });
    return () => {
      active = false;
    };
  }, [idsKey, referenceId, validCount]);

  const backLink = (
    <Button asChild variant="outline">
      <Link href={LIST_PATH}>Volver a mis escenarios</Link>
    </Button>
  );

  if (!validCount) {
    return (
      <div className="space-y-3">
        <p role="alert">Elige entre 2 y 4 escenarios para comparar</p>
        {backLink}
      </div>
    );
  }
  if (state.status === 'loading') {
    return (
      <p role="status" className="text-muted-foreground">
        Cargando comparación…
      </p>
    );
  }
  if (state.status === 'missing') {
    return (
      <div data-testid="bp-cmp-missing" className="space-y-3">
        <p role="alert">Uno de los escenarios ya no existe</p>
        {backLink}
      </div>
    );
  }
  if (state.status === 'error') {
    return (
      <div className="space-y-3">
        <p role="alert" className="text-destructive dark:text-red-400">
          {state.message}
        </p>
        {backLink}
      </div>
    );
  }

  const { comparison } = state;
  return (
    <div className="space-y-4">
      <div className="max-w-xs space-y-2">
        <Label htmlFor="bp-reference">Escenario de referencia</Label>
        <Select
          value={comparison.referenceId}
          onValueChange={(next) =>
            router.replace(`${LIST_PATH}/comparar?ids=${idsKey}&ref=${next}`)
          }
        >
          <SelectTrigger id="bp-reference" data-testid="bp-reference">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {comparison.scenarios.map((scenario) => (
              <SelectItem key={scenario.id} value={scenario.id}>
                {scenario.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div
        data-testid="bp-cmp-grid"
        data-layout={narrow ? 'stacked' : 'side-by-side'}
        className={narrow ? 'flex flex-col gap-4' : 'grid gap-4'}
        style={
          narrow
            ? undefined
            : {
                gridTemplateColumns: `repeat(${comparison.scenarios.length}, minmax(0, 1fr))`,
              }
        }
      >
        {comparison.scenarios.map((scenario) => (
          <ScenarioCard
            key={scenario.id}
            scenario={scenario}
            collapsible={narrow}
          />
        ))}
      </div>
    </div>
  );
}
