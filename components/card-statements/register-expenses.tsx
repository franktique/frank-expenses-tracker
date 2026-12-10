'use client';

import { useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { fixRegister } from '@/lib/card-statements/fixes';
import { shortDate, formatPesos } from '@/lib/card-statements/format';
import { statementName } from '@/lib/card-statements/links';
import { cn } from '@/lib/utils';
import type {
  ReconciledLine,
  ReconciliationResponse,
} from '@/types/card-statements';
import type { Category, Period } from '@/types/funds';
import type { CreatedExpenses, ExpenseRequest } from './use-card-statements';

interface Props {
  lines: ReconciledLine[];
  data: ReconciliationResponse;
  categories: Category[];
  periods: Period[];
  onClose: () => void;
  onRegister: (requests: ExpenseRequest[]) => Promise<CreatedExpenses>;
}

interface Draft {
  description: string;
  category: string;
  period: string;
}

const idOf = (l: ReconciledLine) => `${l.statementId}#${l.line.key}`;

/** Período del mes en que se hizo la compra. */
function periodOf(date: string, periods: Period[]): string {
  const month = +date.slice(5, 7) - 1;
  const year = +date.slice(0, 4);
  return periods.find((p) => p.month === month && p.year === year)?.id ?? '';
}

/** Registra una o varias compras que el banco cobra y la app no tiene. */
export function RegisterExpenses({
  lines: requested,
  data,
  categories,
  periods,
  onClose,
  onRegister,
}: Props) {
  const [savedCount, setSavedCount] = useState<string[]>([]);
  const lines = requested.filter((l) => !savedCount.includes(idOf(l)));
  const initial = useMemo(
    () =>
      Object.fromEntries(
        requested.map((l) => [
          idOf(l),
          {
            description: l.line.description,
            category: data.suggestions[idOf(l)] ?? '',
            period: periodOf(l.line.date, periods),
          },
        ])
      ) as Record<string, Draft>,
    // Solo al abrir: recargar datos no debe borrar lo que se está escribiendo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const [drafts, setDrafts] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const readyCount = lines.filter((l) => {
    const b = drafts[idOf(l)];
    return b.category && b.period && b.description.trim();
  });
  const change = (id: string, change: Partial<Draft>) =>
    setDrafts((bs) => ({ ...bs, [id]: { ...bs[id], ...change } }));

  const save = async () => {
    setSaving(true);
    setError(null);
    const { ready, error: fail } = await onRegister(
      readyCount.map((l) => {
        const b = drafts[idOf(l)];
        const e = data.statements.find((x) => x.id === l.statementId)!;
        return {
          line: idOf(l),
          expense: {
            category_id: b.category,
            period_id: b.period,
            description: b.description.trim(),
            ...fixRegister(l, e),
          },
        };
      })
    );
    if (!fail) return onClose();
    setSavedCount((xs) => [...xs, ...ready]);
    setError(
      ready.length
        ? `${ready.length === 1 ? 'Se guardó 1' : `Se guardaron ${ready.length}`}. Faltan estos: ${fail}`
        : fail
    );
    setSaving(false);
  };

  const one = lines.length === 1;
  return (
    <Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
      <DialogContent
        className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"
        // Un toque por fuera no bota lo escrito.
        onInteractOutside={(ev) => ev.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>
            {one ? 'Registrar este gasto' : `Registrar ${lines.length} gastos`}
          </DialogTitle>
          <DialogDescription>
            {one
              ? 'Revisa la categoría antes de guardar.'
              : 'Solo se guardan los que estén completos.'}
          </DialogDescription>
        </DialogHeader>
        <ul className="divide-y divide-foreground/10">
          {lines.map((l) => {
            const id = idOf(l);
            const b = drafts[id];
            const e = data.statements.find((x) => x.id === l.statementId)!;
            return (
              <li key={id} className="space-y-2 py-4">
                <p className="flex flex-wrap justify-between gap-x-4 text-sm">
                  <span className="text-muted-foreground">
                    {shortDate(l.line.date, true)}, {statementName(e)}
                  </span>
                  <span className="font-medium tabular-nums">
                    {formatPesos(l.line.amount)}
                    {(l.line.installments ?? 1) > 1 &&
                      ` a ${l.line.installments} cuotas`}
                  </span>
                </p>
                <Input
                  className="h-11"
                  aria-label="Descripción"
                  value={b.description}
                  onChange={(ev) =>
                    change(id, { description: ev.target.value })
                  }
                />
                <div className="grid gap-2 sm:grid-cols-2">
                  <Select
                    value={b.category}
                    onValueChange={(v) => change(id, { category: v })}
                  >
                    <SelectTrigger
                      className={cn(
                        'h-11',
                        !b.category &&
                          'border-amber-600 text-amber-700 dark:border-amber-500 dark:text-amber-400'
                      )}
                      aria-label="Categoría"
                    >
                      <SelectValue placeholder="Elige la categoría" />
                    </SelectTrigger>
                    <SelectContent>
                      {categories.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select
                    value={b.period}
                    onValueChange={(v) => change(id, { period: v })}
                  >
                    <SelectTrigger
                      className={cn(
                        'h-11',
                        !b.period &&
                          'border-amber-600 text-amber-700 dark:border-amber-500 dark:text-amber-400'
                      )}
                      aria-label="Período"
                    >
                      <SelectValue placeholder="Elige el período" />
                    </SelectTrigger>
                    <SelectContent>
                      {periods.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </li>
            );
          })}
        </ul>
        {error && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {error}
          </p>
        )}
        <DialogFooter className="sticky -bottom-6 -mx-6 -mb-6 items-center gap-2 border-t border-foreground/10 bg-background px-6 py-4">
          {!one && readyCount.length < lines.length && (
            <span className="text-sm text-amber-700 dark:text-amber-400 sm:mr-auto">
              {lines.length - readyCount.length === 1
                ? 'Falta 1 por completar'
                : `Faltan ${lines.length - readyCount.length} por completar`}
            </span>
          )}
          <Button
            variant="outline"
            className="h-11 w-full sm:w-auto"
            disabled={saving}
            onClick={onClose}
          >
            Cancelar
          </Button>
          <Button
            className="h-11 w-full sm:w-auto"
            disabled={saving || readyCount.length === 0}
            onClick={save}
          >
            {saving && <Loader2 className="animate-spin" aria-hidden />}
            {one
              ? 'Registrar'
              : `Registrar ${readyCount.length} por ${formatPesos(readyCount.reduce((s, l) => s + l.line.amount, 0))}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
