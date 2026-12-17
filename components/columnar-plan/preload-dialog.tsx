'use client';

import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  fetchPeriods,
  fetchPreloadSource,
  fetchSimulations,
  type PeriodOption,
  type SimulationSummary,
} from '@/lib/columnar-plan/api-client';
import { formatCop } from '@/lib/columnar-plan/money';
import { formatMonthLabel, periodToMonthKey } from '@/lib/columnar-plan/months';
import {
  buildMonthCopyChanges,
  buildPreloadChanges,
  countCellsToZero,
  buildPreloadPreview,
  countNewRows,
  parsePreloadSource,
  setItemIncluded,
  type PreloadChanges,
  type PreloadMode,
  type PreloadSource,
} from '@/lib/columnar-plan/preload-mapping';
import type { ColumnarRow, MonthKey } from '@/types/columnar-plan';

export interface PreloadApplyInput extends PreloadChanges {
  label: string;
}

export interface PreloadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  planId: string;
  rows: readonly ColumnarRow[];
  monthKeys: readonly MonthKey[];
  cells: ReadonlyMap<string, number>;
  onApply: (input: PreloadApplyInput) => void;
}

type SourceType = 'period' | 'period_actuals' | 'simulation' | 'month';

const SOURCE_TYPE_OPTIONS: { value: SourceType; label: string }[] = [
  { value: 'period', label: 'Presupuesto de un periodo' },
  { value: 'period_actuals', label: 'Gastos reales de un periodo' },
  { value: 'simulation', label: 'Simulación' },
  { value: 'month', label: 'Otro mes del mismo plan' },
];

const zeroedNotice = (n: number) =>
  n === 1
    ? '1 celda con valor quedará en 0'
    : `${n} celdas con valor quedarán en 0`;

const selectClass =
  'h-9 w-full rounded-md border border-input bg-background px-2 text-sm';

const newRowsNotice = (n: number) =>
  n === 1
    ? 'Se creará 1 fila nueva; deshacer no la elimina.'
    : `Se crearán ${n} filas nuevas; deshacer no las elimina.`;

export function PreloadDialog({
  open,
  onOpenChange,
  planId,
  rows,
  monthKeys,
  cells,
  onApply,
}: PreloadDialogProps) {
  const first = String(monthKeys[0]);
  const last = String(monthKeys[monthKeys.length - 1]);
  const [type, setType] = useState<SourceType>('simulation');
  const [sourceId, setSourceId] = useState('');
  const [mode, setMode] = useState<PreloadMode>('replace');
  const [from, setFrom] = useState(first);
  const [to, setTo] = useState(last);
  const [groupIncomes, setGroupIncomes] = useState(false);
  const [excluded, setExcluded] = useState<ReadonlySet<string>>(new Set());

  const [simulations, setSimulations] = useState<SimulationSummary[]>([]);
  const [periods, setPeriods] = useState<PeriodOption[]>([]);
  const [listError, setListError] = useState<string | null>(null);
  const [source, setSource] = useState<PreloadSource | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [sourceError, setSourceError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setType('simulation');
    setSourceId('');
    setMode('replace');
    setFrom(first);
    setTo(last);
    setGroupIncomes(false);
    setExcluded(new Set());
    setSource(null);
    setLoading(false);
    setListError(null);
    let cancelled = false;
    Promise.all([fetchSimulations(), fetchPeriods()])
      .then(([sims, pers]) => {
        if (cancelled) return;
        setSimulations(Array.isArray(sims) ? sims : []);
        setPeriods(pers);
      })
      .catch(() => {
        if (!cancelled) setListError('No se pudieron cargar las fuentes');
      });
    return () => {
      cancelled = true;
    };
  }, [open, first, last]);

  // Carga la fuente elegida desde el servidor (el mes del plan es local).
  useEffect(() => {
    setSource(null);
    setWarnings([]);
    setSourceError(null);
    setExcluded(new Set());
    setLoading(false);
    if (!sourceId || type === 'month') return;
    let cancelled = false;
    setLoading(true);
    fetchPreloadSource(planId, type, sourceId)
      .then((res) => {
        if (cancelled) return;
        setSource(parsePreloadSource(res));
        setWarnings(res.warnings ?? []);
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setSourceError(
            e instanceof Error ? e.message : 'No se pudo cargar la fuente'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [planId, type, sourceId]);

  const preview = useMemo(() => {
    if (!source) return null;
    let p = buildPreloadPreview(source, rows, { groupIncomes });
    excluded.forEach((key) => {
      p = setItemIncluded(p, key, false);
    });
    return p;
  }, [source, rows, groupIncomes, excluded]);

  const targetMonths = useMemo(() => {
    const a = Number(from);
    const b = Number(to);
    return monthKeys.filter((mk) => mk >= a && mk <= b);
  }, [monthKeys, from, to]);

  // Los mismos cambios alimentan el aviso y `onApply`, así que la cuenta
  // de celdas que quedan en 0 coincide con lo que se aplica.
  const built = useMemo<PreloadApplyInput | null>(() => {
    if (type === 'month') {
      if (sourceId === '') return null;
      return {
        label: 'Precargar mes',
        changes: buildMonthCopyChanges(
          Number(sourceId),
          targetMonths,
          rows.map((r) => r.id),
          cells,
          mode
        ),
        createRows: [],
      };
    }
    if (!preview) return null;
    return {
      label: 'Precargar',
      ...buildPreloadChanges(
        preview,
        targetMonths,
        mode,
        cells,
        undefined,
        rows
      ),
    };
  }, [type, sourceId, preview, targetMonths, mode, cells, rows]);

  const newRows = preview ? countNewRows(preview) : 0;
  const zeroedCells = built ? countCellsToZero(built.changes) : 0;
  const rangeInvalid = targetMonths.length === 0;
  const ready = !rangeInvalid && built !== null;

  const apply = () => {
    if (built) onApply(built);
    onOpenChange(false);
  };

  const negatives = warnings.filter((w) => w.startsWith('NEGATIVE_CLAMPED:'));

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Precargar meses</DialogTitle>
          <DialogDescription>
            Llena los meses elegidos desde el presupuesto o los gastos reales de
            un periodo, una simulación u otro mes del plan. Incluye las filas
            ocultas.
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-3">
          <label className="space-y-1 text-sm">
            <span>Tipo de fuente</span>
            <select
              data-testid="preload-source-type"
              className={selectClass}
              value={type}
              onChange={(e) => {
                setType(e.target.value as SourceType);
                setSourceId('');
              }}
            >
              {SOURCE_TYPE_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span>Fuente</span>
            <select
              className={selectClass}
              value={sourceId}
              onChange={(e) => setSourceId(e.target.value)}
            >
              <option value="">Selecciona…</option>
              {type === 'simulation' &&
                simulations.map((s) => (
                  <option key={s.id} value={String(s.id)}>
                    {s.name}
                  </option>
                ))}
              {(type === 'period' || type === 'period_actuals') &&
                periods.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} ({formatMonthLabel(periodToMonthKey(p))})
                  </option>
                ))}
              {type === 'month' &&
                monthKeys.map((mk) => (
                  <option key={mk} value={String(mk)}>
                    {formatMonthLabel(mk)}
                  </option>
                ))}
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span>Desde</span>
            <select
              className={selectClass}
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            >
              {monthKeys.map((mk) => (
                <option key={mk} value={String(mk)}>
                  {formatMonthLabel(mk)}
                </option>
              ))}
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span>Hasta</span>
            <select
              className={selectClass}
              value={to}
              onChange={(e) => setTo(e.target.value)}
            >
              {monthKeys.map((mk) => (
                <option key={mk} value={String(mk)}>
                  {formatMonthLabel(mk)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {listError && (
          <p role="alert" className="text-xs text-destructive">
            {listError}
          </p>
        )}
        {rangeInvalid && (
          <p role="alert" className="text-xs text-destructive">
            El rango de meses no es válido.
          </p>
        )}

        <fieldset className="flex flex-wrap gap-4 text-sm">
          <legend className="sr-only">Modo</legend>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="preload-mode"
              checked={mode === 'replace'}
              onChange={() => setMode('replace')}
            />
            Reemplazar todo
          </label>
          <label className="flex items-center gap-2">
            <input
              type="radio"
              name="preload-mode"
              checked={mode === 'fillEmpty'}
              onChange={() => setMode('fillEmpty')}
            />
            Solo celdas vacías
          </label>
        </fieldset>

        {type !== 'month' && (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={groupIncomes}
              onChange={(e) => {
                setGroupIncomes(e.target.checked);
                setExcluded(new Set());
              }}
            />
            Agrupar todo en Ingreso principal
          </label>
        )}

        {type === 'month' && sourceId !== '' && (
          <p className="text-sm text-muted-foreground">
            Se copiarán todas las filas (incluidas las ocultas) de{' '}
            {formatMonthLabel(Number(sourceId))} a los meses elegidos.
          </p>
        )}
        {loading && <p className="text-sm text-muted-foreground">Cargando…</p>}
        {sourceError && (
          <p role="alert" className="text-sm text-destructive">
            {sourceError}
          </p>
        )}
        {negatives.length > 0 && (
          <p className="text-xs text-amber-600">
            {negatives.length} categoría(s) con resultado negativo se cargaron
            en 0.
          </p>
        )}

        {zeroedCells > 0 && (
          <p className="text-xs text-amber-600">{zeroedNotice(zeroedCells)}</p>
        )}

        {preview && (
          <div className="space-y-2">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b text-left text-xs text-muted-foreground">
                  <th className="py-1">Origen</th>
                  <th>Destino</th>
                  <th className="text-right">Débito</th>
                  <th className="text-right">Crédito</th>
                </tr>
              </thead>
              <tbody>
                {preview.items.map((item) => (
                  <tr key={item.key} className="border-b last:border-0">
                    <td className="py-1">{item.sourceLabel}</td>
                    <td>
                      {item.target.kind === 'existing' ? (
                        <>
                          {item.target.name}
                          {item.target.hidden && (
                            <span className="ml-1 text-xs text-muted-foreground">
                              (oculta)
                            </span>
                          )}
                        </>
                      ) : (
                        <label className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            aria-label={`Crear fila "${item.target.name}"`}
                            checked={item.include}
                            onChange={(e) =>
                              setExcluded((prev) => {
                                const next = new Set(prev);
                                if (e.target.checked) next.delete(item.key);
                                else next.add(item.key);
                                return next;
                              })
                            }
                          />
                          {item.target.name}
                          <span className="text-xs text-muted-foreground">
                            fila nueva
                          </span>
                        </label>
                      )}
                    </td>
                    {item.section === 'income' ? (
                      <td
                        colSpan={2}
                        data-preload-amount={`${item.key}:debit`}
                        className="text-right tabular-nums"
                      >
                        {formatCop(item.amounts.debit)}
                      </td>
                    ) : (
                      (['debit', 'credit'] as const).map((slot) => (
                        <td
                          key={slot}
                          data-preload-amount={`${item.key}:${slot}`}
                          className="text-right tabular-nums"
                        >
                          {formatCop(item.amounts[slot])}
                        </td>
                      ))
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
            {preview.items.length === 0 && (
              <p className="text-sm text-muted-foreground">
                No hay valores que aplicar
              </p>
            )}
            {newRows > 0 && (
              <p className="text-xs text-muted-foreground">
                {newRowsNotice(newRows)}
              </p>
            )}
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button disabled={!ready} onClick={apply}>
            Aplicar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
