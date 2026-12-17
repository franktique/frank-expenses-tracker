'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { Plus, ScanSearch, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useBudget } from '@/context/budget-context';
import { DebtFormDialog } from './debt-form-dialog';
import { DebtLibreRow } from './debt-libre-row';
import { DebtCardGroup } from './debt-card-group';
import { DebtPaymentDetectionDialog } from './debt-payment-detection-dialog';
import type { CardSummary } from '@/lib/debt-tracking/card-limit';
import type {
  DebtObligation,
  CreditCardDebtGroup,
  CategoryPaymentDetection,
} from '@/types/debt-tracking';

export function DebtTrackingMain() {
  const { activePeriod } = useBudget();

  const [debts, setDebts] = useState<DebtObligation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [formOpen, setFormOpen] = useState(false);
  const [editingDebt, setEditingDebt] = useState<DebtObligation | null>(null);

  const [detectionOpen, setDetectionOpen] = useState(false);
  const [detections, setDetections] = useState<CategoryPaymentDetection[]>([]);
  const [detecting, setDetecting] = useState(false);
  const [detectError, setDetectError] = useState<string | null>(null);

  const [syncing, setSyncing] = useState(false);

  const [cardSummaries, setCardSummaries] = useState<CardSummary[]>([]);
  const [cardsStatus, setCardsStatus] = useState<
    'ok' | 'missing_migration' | 'failed'
  >('ok');
  const [preparing, setPreparing] = useState(false);
  const [prepareError, setPrepareError] = useState<string | null>(null);

  const loadCards = useCallback(async () => {
    try {
      const res = await fetch('/api/debt-obligations/cards');
      const data = await res.json();
      if (res.ok) {
        setCardSummaries(data.cards ?? []);
        setCardsStatus('ok');
      } else {
        setCardSummaries([]);
        setCardsStatus(
          data.code === 'missing_migration' ? 'missing_migration' : 'failed'
        );
      }
    } catch {
      setCardSummaries([]);
      setCardsStatus('failed');
    }
  }, []);

  const loadDebts = useCallback(async () => {
    setError(null);
    try {
      const res = await fetch('/api/debt-obligations');
      if (!res.ok) {
        const data = await res.json();
        if (data.error?.includes('no inicializadas')) {
          // Auto-migrate
          await fetch('/api/migrate-debt-tracking', { method: 'POST' });
          const res2 = await fetch('/api/debt-obligations');
          const data2 = await res2.json();
          setDebts(data2.debts ?? []);
          return;
        }
        setError(data.error ?? 'Error al cargar las deudas');
        return;
      }
      const data = await res.json();
      setDebts(data.debts ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Error de conexión');
    }
  }, []);

  const fetchDebts = useCallback(async () => {
    setLoading(true);
    await Promise.all([loadDebts(), loadCards()]);
    setLoading(false);
  }, [loadDebts, loadCards]);

  async function handlePrepare() {
    setPreparing(true);
    setPrepareError(null);
    try {
      for (const url of [
        '/api/migrate-credit-card-limit',
        '/api/migrate-card-statements',
      ]) {
        const res = await fetch(url, { method: 'POST' });
        if (!res.ok) {
          setPrepareError('No se pudo preparar el cupo y los extractos.');
          return;
        }
      }
      await loadCards();
    } catch {
      setPrepareError('No se pudo preparar el cupo y los extractos.');
    } finally {
      setPreparing(false);
    }
  }

  function handleLimitSaved() {
    void loadCards();
  }

  useEffect(() => {
    fetchDebts();
  }, [fetchDebts]);

  // Split debts into libre and credit-card
  const libreDebts = useMemo(
    () => debts.filter((d) => !d.credit_card_id),
    [debts]
  );

  const cardGroups = useMemo<
    { group: CreditCardDebtGroup; summary?: CardSummary }[]
  >(() => {
    const byCard = new Map<string, DebtObligation[]>();
    for (const debt of debts.filter((d) => d.credit_card_id)) {
      const list = byCard.get(debt.credit_card_id!) ?? [];
      list.push(debt);
      byCard.set(debt.credit_card_id!, list);
    }
    const emptyTotals = {
      saldo_total: 0,
      capital_mensual: 0,
      intereses_mensual: 0,
      seguro_mensual: 0,
      pago_mensual_total: 0,
    };
    const oldestFirst = (list: DebtObligation[]) =>
      [...list].sort(
        (a, b) =>
          new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
      );

    if (cardsStatus === 'ok') {
      // Una tarjeta activa se lista aunque no tenga deudas.
      return cardSummaries.map((summary) => ({
        summary,
        group: {
          credit_card: {
            id: summary.card.id,
            bank_name: summary.card.bank_name,
            franchise: summary.card.franchise,
            last_four_digits: summary.card.last_four_digits,
          },
          debts: oldestFirst(byCard.get(summary.card.id) ?? []),
          totals: emptyTotals,
        },
      }));
    }

    // Sin el resumen de tarjetas solo se pueden agrupar las deudas.
    return Array.from(byCard.values()).map((list) => ({
      group: {
        credit_card: list[0].credit_card!,
        debts: oldestFirst(list),
        totals: emptyTotals,
      },
    }));
  }, [debts, cardSummaries, cardsStatus]);

  function handleEdit(debt: DebtObligation) {
    setEditingDebt(debt);
    setFormOpen(true);
  }

  async function handleDelete(debt: DebtObligation) {
    if (!confirm(`¿Eliminar la deuda "${debt.name}"?`)) return;
    await fetch(`/api/debt-obligations/${debt.id}`, { method: 'DELETE' });
    fetchDebts();
  }

  async function handleApplyPayment(debt: DebtObligation) {
    if (!activePeriod) {
      alert('No hay un periodo activo seleccionado');
      return;
    }
    if (
      !confirm(
        `¿Aplicar un período de amortización a "${debt.name}"?\n\nEsto reducirá el saldo y las cuotas pendientes en un período.`
      )
    ) {
      return;
    }
    await fetch('/api/debt-obligations/apply-period-payments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        period_id: activePeriod.id,
        debt_ids: [debt.id],
      }),
    });
    fetchDebts();
  }

  async function handleDetectPayments() {
    if (!activePeriod) {
      alert('No hay un periodo activo seleccionado');
      return;
    }
    setDetecting(true);
    setDetectError(null);
    try {
      const res = await fetch(
        `/api/debt-obligations/detect-category-payments?period_id=${activePeriod.id}`
      );
      const data = await res.json();
      if (!res.ok) {
        setDetectError(data.error ?? 'Error al detectar pagos');
        return;
      }
      if (data.detections.length === 0) {
        alert(
          'No se encontraron pagos de categorías asociadas a deudas en el periodo actual que no hayan sido aplicados.'
        );
        return;
      }
      setDetections(data.detections);
      setDetectionOpen(true);
    } finally {
      setDetecting(false);
    }
  }

  async function handleSyncDebts() {
    if (!activePeriod) {
      alert('No hay un periodo activo seleccionado');
      return;
    }
    setSyncing(true);
    try {
      const res = await fetch('/api/debt-obligations/sync-to-period', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ period_id: activePeriod.id }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error ?? 'Error al poner al día las deudas');
        return;
      }
      const synced = data.synced ?? [];
      const applied = synced.reduce(
        (sum: number, entry: { applied: number }) => sum + entry.applied,
        0
      );
      if (applied > 0) {
        alert(
          `Se aplicaron ${applied} ${applied === 1 ? 'cuota' : 'cuotas'} en ${synced.length} ${synced.length === 1 ? 'deuda' : 'deudas'}.`
        );
      } else {
        alert('Todas las deudas están al día con el periodo activo.');
      }
      fetchDebts();
    } finally {
      setSyncing(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-2 py-8 text-center">
        <p className="text-destructive">{error}</p>
        <Button variant="outline" onClick={fetchDebts}>
          Reintentar
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          onClick={() => {
            setEditingDebt(null);
            setFormOpen(true);
          }}
          size="sm"
        >
          <Plus className="mr-1 h-4 w-4" />
          Nueva deuda
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={handleDetectPayments}
          disabled={detecting || !activePeriod}
          title={
            !activePeriod ? 'Selecciona un periodo activo primero' : undefined
          }
        >
          {detecting ? (
            <Loader2 className="mr-1 h-4 w-4 animate-spin" />
          ) : (
            <ScanSearch className="mr-1 h-4 w-4" />
          )}
          Detectar pagos del periodo
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={handleSyncDebts}
          disabled={syncing || !activePeriod}
          title={
            !activePeriod
              ? 'Selecciona un periodo activo primero'
              : 'Aplica las cuotas atrasadas hasta el periodo activo según la fecha de cada deuda'
          }
        >
          {syncing ? (
            <Loader2 className="mr-1 h-4 w-4 animate-spin" />
          ) : (
            <RefreshCw className="mr-1 h-4 w-4" />
          )}
          Poner al día
        </Button>
        {activePeriod && (
          <span className="text-xs text-muted-foreground">
            Periodo: {activePeriod.name}
          </span>
        )}
        {detectError && (
          <span className="text-xs text-destructive">{detectError}</span>
        )}
      </div>

      {/* Tabs */}
      <Tabs defaultValue="libre">
        <TabsList>
          <TabsTrigger value="libre">
            Crédito libre / Inversión
            {libreDebts.length > 0 && (
              <span className="ml-1.5 rounded-full bg-muted px-1.5 py-0.5 text-xs">
                {libreDebts.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="tarjetas">
            Tarjetas de crédito
            {cardGroups.length > 0 && (
              <span className="ml-1.5 rounded-full bg-muted px-1.5 py-0.5 text-xs">
                {cardGroups.length}
              </span>
            )}
          </TabsTrigger>
        </TabsList>

        {/* ── Libre tab ── */}
        <TabsContent value="libre" className="mt-4 space-y-3">
          {libreDebts.length === 0 ? (
            <div className="py-12 text-center text-muted-foreground">
              <p>No hay deudas de crédito libre registradas.</p>
              <p className="mt-1 text-sm">
                Haz clic en &quot;Nueva deuda&quot; para agregar una.
              </p>
            </div>
          ) : (
            libreDebts.map((debt) => (
              <DebtLibreRow
                key={debt.id}
                debt={debt}
                onEdit={handleEdit}
                onDelete={handleDelete}
                onApplyPayment={handleApplyPayment}
              />
            ))
          )}
        </TabsContent>

        {/* ── Tarjetas tab ── */}
        <TabsContent value="tarjetas" className="mt-4 space-y-4">
          {cardsStatus === 'missing_migration' && (
            <div className="space-y-2 rounded-lg border p-4 text-sm">
              <p>Falta preparar el cupo y los extractos.</p>
              <Button size="sm" onClick={handlePrepare} disabled={preparing}>
                {preparing && <Loader2 className="mr-1 h-4 w-4 animate-spin" />}
                Preparar cupo y extractos
              </Button>
              {prepareError && (
                <p role="alert" className="text-destructive">
                  {prepareError}
                </p>
              )}
            </div>
          )}
          {cardsStatus === 'failed' && (
            <p role="alert" className="text-sm text-destructive">
              No se pudieron cargar las tarjetas.
            </p>
          )}
          {cardGroups.length === 0
            ? cardsStatus === 'ok' && (
                <div className="py-12 text-center text-muted-foreground">
                  <p>
                    No tienes tarjetas de crédito. Créalas en Tarjetas de
                    crédito.
                  </p>
                </div>
              )
            : cardGroups.map(({ group, summary }) => (
                <DebtCardGroup
                  key={group.credit_card.id}
                  group={group}
                  summary={summary}
                  onEdit={handleEdit}
                  onDelete={handleDelete}
                  onLimitSaved={handleLimitSaved}
                  onStatementsChanged={handleLimitSaved}
                />
              ))}
        </TabsContent>
      </Tabs>

      {/* Dialogs */}
      <DebtFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        debt={editingDebt}
        onSave={fetchDebts}
      />

      {detectionOpen && (
        <DebtPaymentDetectionDialog
          open={detectionOpen}
          onOpenChange={setDetectionOpen}
          periodId={activePeriod?.id ?? ''}
          detections={detections}
          onApplied={fetchDebts}
        />
      )}
    </div>
  );
}
