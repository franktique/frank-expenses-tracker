'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { ConflictBanner } from '@/components/columnar-plan/conflict-banner';
import {
  ColumnarGrid,
  type ColumnarGridHandle,
} from '@/components/columnar-plan/columnar-grid';
import { ColumnarToolbar } from '@/components/columnar-plan/columnar-toolbar';
import { CopyToMonthsDialog } from '@/components/columnar-plan/copy-to-months-dialog';
import { DuplicateMonthDialog } from '@/components/columnar-plan/duplicate-month-dialog';
import { ManageRowsDialog } from '@/components/columnar-plan/manage-rows-dialog';
import { IncreaseDialog } from '@/components/columnar-plan/increase-dialog';
import { PreloadDialog } from '@/components/columnar-plan/preload-dialog';
import { SavingBalancesPanel } from '@/components/columnar-plan/saving-balances-panel';
import type { MonthKey } from '@/types/columnar-plan';
import { useColumnarPlan } from '@/hooks/use-columnar-plan';
import {
  useRowMenuRenderer,
  type RowMenuDialog,
} from '@/hooks/use-row-menu-renderer';
import type { PaymentSlots } from '@/lib/columnar-plan/fill-actions';
import { buildExportModel } from '@/lib/columnar-plan/export-model';
import {
  downloadExcelFile,
  generateColumnarPlanExcel,
  generateColumnarPlanFilename,
} from '@/lib/excel-export-utils';

const DEFAULT_SLOTS: PaymentSlots = ['debit'];

export default function SimularColumnarPlanPage() {
  const params = useParams<{ id: string }>();
  const planId = String(params.id);
  const gridRef = useRef<ColumnarGridHandle>(null);
  const columnar = useColumnarPlan(planId);
  const [dialog, setDialog] = useState<RowMenuDialog | null>(null);
  const [manageOpen, setManageOpen] = useState(false);
  const [preloadOpen, setPreloadOpen] = useState(false);

  const { rows, monthKeys, cells, fillRight, setRowHidden, removeRow } =
    columnar;

  const renderRowMenu = useRowMenuRenderer({
    gridRef,
    monthKeys,
    rows,
    paymentView: columnar.paymentView,
    cells,
    fillRight,
    setRowHidden,
    removeRow,
    openDialog: setDialog,
  });
  const dialogRow =
    dialog && 'rowId' in dialog
      ? rows.find((r) => r.id === dialog.rowId)
      : undefined;

  if (columnar.status === 'loading') {
    return (
      <div className="space-y-4 p-4">
        <Skeleton className="h-10 w-1/2" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (columnar.status === 'notFound') {
    return (
      <div className="space-y-3 p-6">
        <h1 className="text-xl font-semibold">Plan no encontrado</h1>
        <Link href="/simular-columnar" className="text-primary underline">
          Volver a planes
        </Link>
      </div>
    );
  }

  if (columnar.status === 'error' || !columnar.plan || !columnar.totals) {
    return (
      <div className="space-y-3 p-6">
        <p role="alert" className="text-destructive">
          {columnar.error ?? 'No se pudo cargar el plan'}
        </p>
        <Button variant="outline" size="sm" onClick={columnar.reload}>
          Reintentar
        </Button>
      </div>
    );
  }

  const { plan, totals } = columnar;

  return (
    <div className="space-y-3 p-3 sm:p-4">
      <Link
        href="/simular-columnar"
        className="text-sm text-muted-foreground hover:underline"
      >
        ← Planes
      </Link>
      {columnar.conflict && <ConflictBanner onReload={columnar.reload} />}
      {columnar.actionError && (
        <Alert variant="destructive">
          <AlertDescription className="flex items-center justify-between gap-2">
            <span>{columnar.actionError}</span>
            <Button
              size="sm"
              variant="ghost"
              onClick={columnar.dismissActionError}
            >
              Cerrar
            </Button>
          </AlertDescription>
        </Alert>
      )}
      <ColumnarToolbar
        name={plan.name}
        initialBalanceCents={columnar.initialBalanceCents}
        startMonthKey={plan.startMonthKey}
        monthCount={plan.monthCount}
        firstNegativeMonthKey={totals.firstNegativeMonthKey}
        saveStatus={columnar.saveStatus}
        saveRejected={Boolean(columnar.saveError)}
        busy={columnar.busy}
        paymentView={columnar.paymentView}
        onPaymentViewChange={columnar.setPaymentView}
        onSetInitialBalance={columnar.setInitialBalance}
        onAddMonth={columnar.addMonth}
        onPrependMonth={columnar.prependMonth}
        onAddYear={columnar.addYear}
        onDeleteMonth={(position) =>
          position === 'first'
            ? columnar.deleteFirstMonth()
            : columnar.deleteLastMonth()
        }
        onJumpToMonth={(mk) => gridRef.current?.scrollToMonth(mk)}
        canUndo={columnar.canUndo}
        canRedo={columnar.canRedo}
        onUndo={columnar.undo}
        onRedo={columnar.redo}
        onPreload={() => setPreloadOpen(true)}
        onExport={() => {
          const model = buildExportModel({
            planName: plan.name,
            monthKeys: columnar.monthKeys,
            rows: columnar.rows,
            subgroups: columnar.subgroups,
            cells: columnar.cells,
            initialBalanceCents: columnar.initialBalanceCents,
          });
          downloadExcelFile(
            generateColumnarPlanExcel(model),
            generateColumnarPlanFilename(
              plan.name,
              model.firstMonthKey,
              model.lastMonthKey
            )
          );
        }}
        compareWithActual={columnar.compareWithActual}
        onToggleCompare={columnar.setCompareWithActual}
        compareLoading={columnar.actualsLoading}
        compareError={columnar.actualsError}
        onManageRows={() => {
          setManageOpen(true);
          void columnar.loadCategories();
        }}
      />
      <SavingBalancesPanel
        rows={columnar.rows}
        startMonthKey={plan.startMonthKey}
        open={columnar.viewState.savingBalancesOpen === true}
        onOpenChange={columnar.setSavingBalancesOpen}
        onSetBalance={columnar.setRowInitialBalance}
      />
      {columnar.saveError && (
        <Alert variant="destructive">
          <AlertDescription className="flex items-center justify-between gap-2">
            <span>
              No se pudo guardar: {columnar.saveError}. Revisa las celdas
              marcadas en rojo.
            </span>
            <Button
              size="sm"
              variant="ghost"
              onClick={columnar.dismissSaveError}
            >
              Cerrar
            </Button>
          </AlertDescription>
        </Alert>
      )}
      <ColumnarGrid
        ref={gridRef}
        monthKeys={columnar.monthKeys}
        rows={columnar.rows}
        subgroups={columnar.subgroups}
        cells={columnar.cells}
        totals={totals}
        pendingKeys={columnar.pendingKeys}
        paymentView={columnar.paymentView}
        onCellChange={columnar.setCell}
        errorKeys={columnar.errorKeys}
        onApplyChanges={columnar.applyChanges}
        onApplyFill={columnar.applyFill}
        onUndo={columnar.undo}
        onRedo={columnar.redo}
        onDuplicateMonth={(mk) =>
          setDialog({ type: 'duplicate', monthKey: mk })
        }
        onClearMonth={columnar.clearMonth}
        renderRowMenu={renderRowMenu}
        viewState={columnar.viewState}
        onViewStateChange={columnar.updateViewState}
        comparison={columnar.comparison}
      />
      <ManageRowsDialog
        open={manageOpen}
        onOpenChange={setManageOpen}
        rows={columnar.rows}
        subgroups={columnar.subgroups}
        categories={columnar.categories}
        categoriesLoading={columnar.categoriesLoading}
        categoriesError={columnar.categoriesError}
        busy={columnar.busy}
        onAddCategory={columnar.addCategoryRow}
        onAddConcept={columnar.addConceptRow}
        onRenameRow={columnar.renameRow}
        onMoveRow={(id, dir) => void columnar.moveRow(id, dir)}
        onAssignSubgroup={columnar.assignSubgroup}
        onAddSubgroup={columnar.addSubgroup}
        onRenameSubgroup={columnar.renameSubgroup}
        onDeleteSubgroup={columnar.deleteSubgroup}
      />
      <PreloadDialog
        open={preloadOpen}
        onOpenChange={setPreloadOpen}
        planId={planId}
        rows={columnar.rows}
        monthKeys={columnar.monthKeys}
        cells={columnar.cells}
        onApply={(input) => void columnar.preload(input)}
      />
      <CopyToMonthsDialog
        open={dialog?.type === 'copy'}
        onOpenChange={(o) => !o && setDialog(null)}
        rowName={dialogRow?.name ?? ''}
        monthKeys={monthKeys}
        sourceMonthKey={dialog?.monthKey ?? monthKeys[0]}
        slots={dialog && 'slots' in dialog ? dialog.slots : DEFAULT_SLOTS}
        onApply={(targets) =>
          dialog &&
          'rowId' in dialog &&
          columnar.copyToMonths(
            dialog.rowId,
            dialog.monthKey,
            targets,
            dialog.slots
          )
        }
      />
      <IncreaseDialog
        open={dialog?.type === 'increase'}
        onOpenChange={(o) => !o && setDialog(null)}
        rowName={dialogRow?.name ?? ''}
        monthKeys={monthKeys}
        defaultStartMonthKey={dialog?.monthKey ?? monthKeys[0]}
        slots={dialog && 'slots' in dialog ? dialog.slots : DEFAULT_SLOTS}
        onApply={(start, bp, repeat) =>
          dialog &&
          'rowId' in dialog &&
          columnar.increaseRow(dialog.rowId, start, bp, repeat, dialog.slots)
        }
      />
      <DuplicateMonthDialog
        open={dialog?.type === 'duplicate'}
        onOpenChange={(o) => !o && setDialog(null)}
        monthKeys={monthKeys}
        defaultSourceMonthKey={dialog?.monthKey ?? monthKeys[0]}
        onApply={columnar.duplicateMonth}
      />
    </div>
  );
}
