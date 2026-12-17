'use client';

import { useState, useMemo } from 'react';
import { Pencil, Trash2, ChevronDown, ChevronUp } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import {
  calculateCreditCardGroupTotals,
  generateConsolidatedCardProjection,
  calculateDebtMonthlyBreakdown,
} from '@/lib/debt-tracking-calculations';
import { formatPesos, shortDate } from '@/lib/card-statements/format';
import type { CardSummary } from '@/lib/debt-tracking/card-limit';
import type {
  CreditCardDebtGroup,
  DebtObligation,
} from '@/types/debt-tracking';
import { CardLimitEditor } from './card-limit-editor';
import { CardStatementsPanel } from './card-statements-panel';

interface DebtCardGroupProps {
  group: CreditCardDebtGroup;
  /** Cupo, saldo y extractos de la tarjeta; sin él solo se muestran las deudas. */
  summary?: CardSummary;
  onEdit: (debt: DebtObligation) => void;
  onDelete: (debt: DebtObligation) => void;
  onLimitSaved?: (cardId: string, limit: number | null) => void;
  /** Se cargó, reemplazó o eliminó un extracto de la tarjeta. */
  onStatementsChanged?: () => void;
}

function formatCurrency(value: number): string {
  return new Intl.NumberFormat('es-CO', {
    style: 'currency',
    currency: 'COP',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value);
}

function FranchiseBadge({ franchise }: { franchise: string }) {
  const labels: Record<string, string> = {
    visa: 'Visa',
    mastercard: 'Mastercard',
    american_express: 'Amex',
    discover: 'Discover',
    other: 'Otra',
  };
  return (
    <Badge variant="outline" className="text-xs font-bold uppercase">
      {labels[franchise] ?? franchise}
    </Badge>
  );
}

function CardLimitBlock({
  summary,
  onLimitSaved,
  onOpenStatements,
}: {
  summary: CardSummary;
  onLimitSaved?: (cardId: string, limit: number | null) => void;
  onOpenStatements: () => void;
}) {
  const { card, limit, statements } = summary;
  const latest = statements[0];
  const source =
    limit.balanceSource === 'statement' && limit.balanceCutoff
      ? `según extracto del ${shortDate(limit.balanceCutoff, true)}`
      : 'según deudas registradas';
  const used = limit.usedPercent;

  return (
    <div
      data-testid="card-limit-block"
      className="flex flex-wrap items-start gap-x-8 gap-y-3 border-t px-4 py-3"
    >
      <CardLimitEditor
        cardId={card.id}
        limit={card.credit_limit}
        onSaved={(value) => onLimitSaved?.(card.id, value)}
      />

      <div className="text-sm">
        <span className="font-medium">
          Saldo actual {formatPesos(limit.balance)}
        </span>
        <div className="flex flex-wrap gap-x-2 text-xs text-muted-foreground">
          <span>{source}</span>
          {limit.balanceSource === 'statement' &&
            latest?.totalBalanceSource === 'computed' && (
              <span>saldo calculado</span>
            )}
        </div>
      </div>

      {limit.available !== null && used !== null && (
        <div className="min-w-40 text-sm">
          <span
            className={`font-medium ${limit.overLimit ? 'text-destructive' : ''}`}
          >
            Cupo disponible {formatPesos(limit.available)}
          </span>
          <div
            role="progressbar"
            aria-label="Cupo usado"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.min(100, used)}
            className="mt-1 h-2 w-full overflow-hidden rounded bg-muted"
          >
            <div
              className={`h-full ${limit.overLimit ? 'bg-destructive' : 'bg-primary'}`}
              style={{ width: `${Math.min(100, Math.max(0, used))}%` }}
            />
          </div>
          <span className="text-xs text-muted-foreground">{used} % usado</span>
        </div>
      )}

      {limit.overLimit && limit.available !== null && (
        <p role="status" className="basis-full text-sm text-destructive">
          Sobrecupo: el saldo supera el cupo en {formatPesos(-limit.available)}
        </p>
      )}

      <div className="ml-auto self-center">
        <Button variant="outline" className="h-11" onClick={onOpenStatements}>
          Extractos ({statements.length})
        </Button>
      </div>

      {limit.debtsDifference !== null && (
        <p className="basis-full text-xs text-muted-foreground">
          {`Deudas registradas: ${formatPesos(limit.debtsBalance)} (${
            limit.debtsDifference === 0
              ? 'coinciden con el extracto'
              : `difieren ${formatPesos(Math.abs(limit.debtsDifference))} del extracto`
          })`}
        </p>
      )}
    </div>
  );
}

export function DebtCardGroup({
  group,
  summary,
  onEdit,
  onDelete,
  onLimitSaved,
  onStatementsChanged,
}: DebtCardGroupProps) {
  const [statementsOpen, setStatementsOpen] = useState(false);
  const [view, setView] = useState<'mensual' | 'proyeccion'>('mensual');
  const [liquidated, setLiquidated] = useState<Set<string>>(new Set());
  const [collapsed, setCollapsed] = useState(false);

  const { credit_card, debts } = group;

  const activeDebts = useMemo(
    () => debts.filter((d) => !liquidated.has(d.id)),
    [debts, liquidated]
  );

  const totals = useMemo(
    () => calculateCreditCardGroupTotals(activeDebts),
    [activeDebts]
  );

  const consolidatedProjection = useMemo(
    () =>
      view === 'proyeccion'
        ? generateConsolidatedCardProjection(activeDebts)
        : [],
    [activeDebts, view]
  );

  function toggleLiquidated(id: string) {
    setLiquidated((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  return (
    <div className="overflow-hidden rounded-lg border">
      {/* Card header */}
      <div className="flex flex-wrap items-center gap-3 bg-muted/30 px-4 py-3">
        <button
          onClick={() => setCollapsed((v) => !v)}
          className="text-muted-foreground hover:text-foreground"
        >
          {collapsed ? (
            <ChevronDown className="h-4 w-4" />
          ) : (
            <ChevronUp className="h-4 w-4" />
          )}
        </button>

        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <FranchiseBadge franchise={credit_card.franchise} />
          <span className="truncate font-semibold">
            {credit_card.bank_name}
          </span>
          <span className="text-sm text-muted-foreground">
            ···{credit_card.last_four_digits}
          </span>
          {summary && !summary.card.is_active && (
            <Badge variant="outline" className="text-xs">
              inactiva
            </Badge>
          )}
          <Badge variant="secondary" className="text-xs">
            {debts.length} {debts.length === 1 ? 'deuda' : 'deudas'}
          </Badge>
        </div>

        <div className="hidden shrink-0 items-center gap-4 text-sm sm:flex">
          <div className="text-right">
            <div className="text-xs text-muted-foreground">Saldo total</div>
            <div className="font-bold">
              {formatCurrency(totals.saldo_total)}
            </div>
          </div>
          <div className="text-right">
            <div className="text-xs text-muted-foreground">Pago mensual</div>
            <div className="font-bold text-primary">
              {formatCurrency(totals.pago_mensual_total)}
            </div>
          </div>
          <div className="text-right">
            <div className="text-xs text-muted-foreground">Capital</div>
            <div className="font-semibold text-blue-600">
              {formatCurrency(totals.capital_mensual)}
            </div>
          </div>
          <div className="text-right">
            <div className="text-xs text-muted-foreground">Intereses</div>
            <div className="font-semibold text-amber-600">
              {formatCurrency(totals.intereses_mensual)}
            </div>
          </div>
          {totals.seguro_mensual > 0 && (
            <div className="text-right">
              <div className="text-xs text-muted-foreground">Seguros</div>
              <div className="font-semibold text-purple-600">
                {formatCurrency(totals.seguro_mensual)}
              </div>
            </div>
          )}
        </div>
      </div>

      {summary && (
        <CardLimitBlock
          summary={summary}
          onLimitSaved={onLimitSaved}
          onOpenStatements={() => setStatementsOpen(true)}
        />
      )}
      {summary && (
        <CardStatementsPanel
          summary={summary}
          open={statementsOpen}
          onOpenChange={setStatementsOpen}
          onChanged={() => onStatementsChanged?.()}
        />
      )}

      {!collapsed && (
        <>
          {/* View toggle */}
          <div className="flex items-center gap-2 px-4 pt-3">
            <div className="flex overflow-hidden rounded-md border text-sm">
              <button
                className={`px-3 py-1.5 ${
                  view === 'mensual'
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-background hover:bg-muted'
                }`}
                onClick={() => setView('mensual')}
              >
                Vista mensual
              </button>
              <button
                className={`px-3 py-1.5 ${
                  view === 'proyeccion'
                    ? 'bg-primary text-primary-foreground'
                    : 'bg-background hover:bg-muted'
                }`}
                onClick={() => setView('proyeccion')}
              >
                Proyección consolidada
              </button>
            </div>
            {liquidated.size > 0 && (
              <span className="text-xs text-muted-foreground">
                {liquidated.size} deuda(s) marcada(s) como liquidada(s)
              </span>
            )}
          </div>

          <div className="px-4 pb-4 pt-3">
            {view === 'mensual' ? (
              <MensualView
                debts={debts}
                liquidated={liquidated}
                onToggleLiquidated={toggleLiquidated}
                onEdit={onEdit}
                onDelete={onDelete}
              />
            ) : (
              <ProyeccionView
                projection={consolidatedProjection}
                debts={activeDebts}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}

// ─── Mensual View ────────────────────────────────────────────────────────────

function MensualView({
  debts,
  liquidated,
  onToggleLiquidated,
  onEdit,
  onDelete,
}: {
  debts: DebtObligation[];
  liquidated: Set<string>;
  onToggleLiquidated: (id: string) => void;
  onEdit: (debt: DebtObligation) => void;
  onDelete: (debt: DebtObligation) => void;
}) {
  const activeDebts = debts.filter((d) => !liquidated.has(d.id));
  const totalTotals = calculateCreditCardGroupTotals(activeDebts);

  return (
    <div className="overflow-x-auto rounded border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="w-8">Liq.</TableHead>
            <TableHead>Deuda</TableHead>
            <TableHead className="text-right">Saldo</TableHead>
            <TableHead className="text-right">Cuotas pend.</TableHead>
            <TableHead className="text-right">Capital</TableHead>
            <TableHead className="text-right">Intereses</TableHead>
            <TableHead className="text-right">Seguro</TableHead>
            <TableHead className="text-right">Pago mensual</TableHead>
            <TableHead className="w-16"></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {debts.map((debt) => {
            const isLiquidated = liquidated.has(debt.id);
            const breakdown = calculateDebtMonthlyBreakdown(debt);
            return (
              <TableRow
                key={debt.id}
                className={isLiquidated ? 'opacity-50' : ''}
              >
                <TableCell>
                  <input
                    type="checkbox"
                    checked={isLiquidated}
                    onChange={() => onToggleLiquidated(debt.id)}
                    className="cursor-pointer"
                  />
                </TableCell>
                <TableCell>
                  <span
                    className={
                      isLiquidated ? 'text-muted-foreground line-through' : ''
                    }
                  >
                    {debt.name}
                  </span>
                  {debt.category && (
                    <span className="ml-1 text-xs text-muted-foreground">
                      · {debt.category.name}
                    </span>
                  )}
                </TableCell>
                <TableCell className="text-right font-mono">
                  {formatCurrency(debt.saldo_actual)}
                </TableCell>
                <TableCell className="text-right">
                  {debt.cuotas_pendientes}
                </TableCell>
                <TableCell className="text-right font-mono text-blue-600">
                  {formatCurrency(breakdown.capital)}
                </TableCell>
                <TableCell className="text-right font-mono text-amber-600">
                  {formatCurrency(breakdown.intereses)}
                </TableCell>
                <TableCell className="text-right font-mono text-purple-600">
                  {breakdown.seguro > 0
                    ? formatCurrency(breakdown.seguro)
                    : '—'}
                </TableCell>
                <TableCell className="text-right font-mono font-semibold">
                  {formatCurrency(debt.pago_mensual)}
                </TableCell>
                <TableCell>
                  <div className="flex justify-end gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 w-6 p-0"
                      onClick={() => onEdit(debt)}
                    >
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-6 w-6 p-0 text-destructive hover:text-destructive"
                      onClick={() => onDelete(debt)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
        {/* Totals row */}
        <tfoot>
          <TableRow className="bg-muted/30 font-semibold">
            <TableCell colSpan={2} className="text-right">
              Totales activos:
            </TableCell>
            <TableCell className="text-right font-mono">
              {formatCurrency(totalTotals.saldo_total)}
            </TableCell>
            <TableCell />
            <TableCell className="text-right font-mono text-blue-600">
              {formatCurrency(totalTotals.capital_mensual)}
            </TableCell>
            <TableCell className="text-right font-mono text-amber-600">
              {formatCurrency(totalTotals.intereses_mensual)}
            </TableCell>
            <TableCell className="text-right font-mono text-purple-600">
              {totalTotals.seguro_mensual > 0
                ? formatCurrency(totalTotals.seguro_mensual)
                : '—'}
            </TableCell>
            <TableCell className="text-right font-mono">
              {formatCurrency(totalTotals.pago_mensual_total)}
            </TableCell>
            <TableCell />
          </TableRow>
        </tfoot>
      </Table>
    </div>
  );
}

// ─── Proyeccion View ──────────────────────────────────────────────────────────

function ProyeccionView({
  projection,
  debts,
}: {
  projection: ReturnType<typeof generateConsolidatedCardProjection>;
  debts: DebtObligation[];
}) {
  if (projection.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No hay cuotas pendientes para proyectar.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Proyección consolidada de {debts.length} deuda(s) activa(s)
      </p>
      <div className="overflow-x-auto rounded border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Mes</TableHead>
              <TableHead className="text-right">Capital total</TableHead>
              <TableHead className="text-right">Intereses total</TableHead>
              <TableHead className="text-right">Seguros total</TableHead>
              <TableHead className="text-right">Pago total</TableHead>
              <TableHead>Desglose</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {projection.map((month) => (
              <TableRow key={month.month}>
                <TableCell className="whitespace-nowrap font-medium">
                  {new Date(month.month + '-01').toLocaleDateString('es-CO', {
                    month: 'long',
                    year: 'numeric',
                  })}
                </TableCell>
                <TableCell className="text-right font-mono text-blue-600">
                  {formatCurrency(month.totalPrincipal)}
                </TableCell>
                <TableCell className="text-right font-mono text-amber-600">
                  {formatCurrency(month.totalInterest)}
                </TableCell>
                <TableCell className="text-right font-mono text-purple-600">
                  {month.totalInsurance > 0
                    ? formatCurrency(month.totalInsurance)
                    : '—'}
                </TableCell>
                <TableCell className="text-right font-mono font-semibold">
                  {formatCurrency(month.totalPayment)}
                </TableCell>
                <TableCell>
                  <div className="space-y-0.5 text-xs text-muted-foreground">
                    {month.debtBreakdown.map((d, i) => (
                      <div key={i}>
                        {d.name}: {formatCurrency(d.payment)}
                      </div>
                    ))}
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
