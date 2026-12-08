'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ApiError,
  createPlan,
  fetchSimulations,
  type SimulationSummary,
} from '@/lib/columnar-plan/api-client';
import { centsToDecimalString } from '@/lib/columnar-plan/money';
import { toMonthKey } from '@/lib/columnar-plan/months';
import { validateName } from '@/lib/columnar-plan/names';
import { parsePastedAmount } from '@/lib/columnar-plan/paste-parse';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { CELL_ERROR_MESSAGES } from './columnar-cell';

export const LOCAL_STRUCTURE_MISSING_MESSAGE =
  'El orden y las exclusiones de esa simulación no están guardados en este navegador; se usará orden alfabético.';

const MONTH_NAMES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];
const MONTH_COUNTS = [1, 12, 24, 36] as const;

function readLocalIds(key: string): string[] | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((v): v is string => typeof v === 'string')
      : null;
  } catch {
    return null;
  }
}

function readLocalStructure(simulationId: number) {
  const categoryOrder = readLocalIds(
    `simulation_${simulationId}_category_order`
  );
  const excludedCategoryIds = readLocalIds(
    `simulation_${simulationId}_excluded_categories`
  );
  if (!categoryOrder && !excludedCategoryIds) return null;
  return {
    ...(categoryOrder ? { categoryOrder } : {}),
    ...(excludedCategoryIds ? { excludedCategoryIds } : {}),
  };
}

function parseSignedBalance(text: string): string | null {
  const trimmed = text.trim();
  const negative = trimmed.startsWith('-');
  const parsed = parsePastedAmount(negative ? trimmed.slice(1) : trimmed);
  if ('empty' in parsed) return negative ? null : '0';
  if (!parsed.ok) return null;
  return centsToDecimalString(negative ? -parsed.cents : parsed.cents);
}

export interface CreatePlanDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: (planId: string) => void;
}

export function CreatePlanDialog({
  open,
  onOpenChange,
  onCreated,
}: CreatePlanDialogProps) {
  const now = new Date();
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [month0, setMonth0] = useState(now.getMonth());
  const [year, setYear] = useState(String(now.getFullYear()));
  const [balance, setBalance] = useState('');
  const [balanceError, setBalanceError] = useState<string | null>(null);
  const [monthCount, setMonthCount] = useState<number>(12);
  const [copy, setCopy] = useState(false);
  const [simulations, setSimulations] = useState<SimulationSummary[]>([]);
  const [simulationId, setSimulationId] = useState<string>('');
  const [simulationError, setSimulationError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Al abrir, el formulario parte limpio (no conserva lo de la vez anterior).
  useEffect(() => {
    if (!open) return;
    const today = new Date();
    setName('');
    setNameError(null);
    setMonth0(today.getMonth());
    setYear(String(today.getFullYear()));
    setBalance('');
    setBalanceError(null);
    setMonthCount(12);
    setCopy(false);
    setSimulationId('');
    setSimulationError(null);
    setSubmitting(false);
    setFormError(null);
  }, [open]);

  useEffect(() => {
    if (!copy || simulations.length > 0) return;
    let cancelled = false;
    fetchSimulations()
      .then((list) => {
        if (!cancelled) setSimulations(Array.isArray(list) ? list : []);
      })
      .catch(() => {
        if (!cancelled) setFormError('No se pudieron cargar las simulaciones');
      });
    return () => {
      cancelled = true;
    };
  }, [copy, simulations.length]);

  const localStructure = useMemo(
    () =>
      copy && simulationId ? readLocalStructure(Number(simulationId)) : null,
    [copy, simulationId]
  );
  const structureMissing = copy && simulationId !== '' && !localStructure;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    const validName = validateName('plan', name);
    if (!validName.ok) {
      setNameError(
        validName.reason === 'empty'
          ? 'El nombre es obligatorio'
          : 'El nombre es demasiado largo (máximo 80 caracteres)'
      );
      return;
    }
    const yearNumber = Number(year);
    if (
      !Number.isInteger(yearNumber) ||
      yearNumber < 1900 ||
      yearNumber > 2200
    ) {
      setFormError('Ingresa un año válido');
      return;
    }
    const initialBalance = parseSignedBalance(balance);
    if (initialBalance === null) {
      setBalanceError(CELL_ERROR_MESSAGES.invalid);
      return;
    }
    if (copy && !simulationId) {
      setSimulationError('Elige una simulación de origen');
      return;
    }
    setSubmitting(true);
    try {
      const { plan } = await createPlan({
        name: validName.name,
        startMonthKey: toMonthKey(yearNumber, month0),
        monthCount: monthCount as (typeof MONTH_COUNTS)[number],
        initialBalance,
        ...(copy && simulationId
          ? {
              copyStructureFromSimulationId: Number(simulationId),
              localStructure,
            }
          : {}),
      });
      onCreated(plan.id);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'NAME_TAKEN') {
        setNameError('Ya existe un plan con ese nombre');
      } else {
        setFormError(
          err instanceof ApiError ? err.message : 'No se pudo crear el plan'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <form onSubmit={submit} className="space-y-4" noValidate>
          <DialogHeader>
            <DialogTitle>Crear plan</DialogTitle>
            <DialogDescription>
              Un plan proyecta ingresos, gastos y ahorros mes a mes.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-1">
            <Label htmlFor="plan-name">Nombre</Label>
            <Input
              id="plan-name"
              value={name}
              maxLength={80}
              aria-invalid={nameError ? true : undefined}
              onChange={(e) => {
                setName(e.target.value);
                setNameError(null);
              }}
              placeholder="Proyección 2027"
              autoFocus
            />
            {nameError && (
              <p role="alert" className="text-xs text-destructive">
                {nameError}
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label>Mes de inicio</Label>
              <Select
                value={String(month0)}
                onValueChange={(v) => setMonth0(Number(v))}
              >
                <SelectTrigger aria-label="Mes de inicio">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MONTH_NAMES.map((label, i) => (
                    <SelectItem key={label} value={String(i)}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="plan-year">Año de inicio</Label>
              <Input
                id="plan-year"
                inputMode="numeric"
                value={year}
                onChange={(e) => setYear(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="plan-balance">Saldo inicial (opcional)</Label>
              <Input
                id="plan-balance"
                inputMode="decimal"
                value={balance}
                placeholder="0"
                aria-invalid={balanceError ? true : undefined}
                onChange={(e) => {
                  setBalance(e.target.value);
                  setBalanceError(null);
                }}
              />
              {balanceError && (
                <p role="alert" className="text-xs text-destructive">
                  {balanceError}
                </p>
              )}
            </div>
            <div className="space-y-1">
              <Label>Meses iniciales</Label>
              <Select
                value={String(monthCount)}
                onValueChange={(v) => setMonthCount(Number(v))}
              >
                <SelectTrigger aria-label="Meses iniciales">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MONTH_COUNTS.map((n) => (
                    <SelectItem key={n} value={String(n)}>
                      {n} {n === 1 ? 'mes' : 'meses'}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <Checkbox
                id="plan-copy"
                checked={copy}
                onCheckedChange={(v) => {
                  setCopy(v === true);
                  setSimulationError(null);
                }}
              />
              <Label htmlFor="plan-copy">
                Copiar estructura desde simulación
              </Label>
            </div>
            {copy && (
              <Select
                value={simulationId}
                onValueChange={(v) => {
                  setSimulationId(v);
                  setSimulationError(null);
                }}
              >
                <SelectTrigger aria-label="Simulación de origen">
                  <SelectValue placeholder="Elige una simulación" />
                </SelectTrigger>
                <SelectContent>
                  {simulations.map((s) => (
                    <SelectItem key={s.id} value={String(s.id)}>
                      {s.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {simulationError && (
              <p role="alert" className="text-xs text-destructive">
                {simulationError}
              </p>
            )}
            {structureMissing && (
              <p className="text-xs text-muted-foreground">
                {LOCAL_STRUCTURE_MISSING_MESSAGE}
              </p>
            )}
          </div>

          {formError && (
            <p role="alert" className="text-sm text-destructive">
              {formError}
            </p>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={submitting}>
              {submitting ? 'Creando…' : 'Crear plan'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
