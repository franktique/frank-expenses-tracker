'use client';

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  MoreHorizontal,
} from 'lucide-react';
import type { CellSlot } from '@/lib/columnar-plan/cell-key';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { useColumnarGridNavigation } from '@/hooks/use-columnar-grid-navigation';
import { useColumnarFillDrag } from '@/hooks/use-columnar-fill-drag';
import type { DropTarget, FillPlan } from '@/lib/columnar-plan/fill-actions';
import type { CellChangeRecord } from '@/lib/columnar-plan/undo-stack';
import { cn } from '@/lib/utils';
import { formatMonthLabel, fromMonthKey } from '@/lib/columnar-plan/months';
import {
  buildColumns,
  toggleSection,
  toggleSubgroup,
  toggleYear,
  type GridColumn,
} from '@/lib/columnar-plan/view-state';
import { formatCop } from '@/lib/columnar-plan/money';
import type { ColumnarComparison } from '@/lib/columnar-plan/compare';
import type { PlanTotals } from '@/lib/columnar-plan/calculations';
import { TooltipProvider } from '@/components/ui/tooltip';
import type {
  ColumnarRow as RowModel,
  ColumnarSubgroup,
  ColumnarViewState,
  MonthKey,
  PaymentType,
  PaymentView,
  PlanSection,
} from '@/types/columnar-plan';
import { ColumnarRow } from './columnar-row';
import { ColumnarTotalsFooter } from './columnar-totals-footer';
import {
  RowTotalCells,
  SUBCOLUMNS,
  YearTotalCell,
  rowTotalsData,
} from './columnar-total-cells';

export interface ColumnarGridHandle {
  scrollToMonth: (monthKey: MonthKey) => void;
  /** Celda seleccionada (para el origen de "Rellenar" y similares). */
  getSelection: () => {
    rowId: string;
    monthKey: MonthKey;
    slot: CellSlot;
  } | null;
}

export interface ColumnarGridProps {
  monthKeys: MonthKey[];
  rows: RowModel[];
  subgroups: ColumnarSubgroup[];
  cells: ReadonlyMap<string, number>;
  totals: PlanTotals;
  pendingKeys: ReadonlySet<string>;
  showHidden?: boolean;
  /** Débito/Crédito por mes (`split`) o solo el total (`total`). */
  paymentView?: PaymentView;
  onCellChange: (
    rowId: string,
    monthKey: number,
    paymentType: PaymentType,
    cents: number
  ) => void;
  errorKeys?: ReadonlySet<string>;
  /** Acciones masivas y borrado: un paso de deshacer cada una. */
  onApplyChanges?: (label: string, changes: CellChangeRecord[]) => void;
  onUndo?: () => void;
  onRedo?: () => void;
  /** Relleno con el tirador o el teclado: un solo paso de deshacer. */
  onApplyFill?: (plan: FillPlan) => void;
  /** Resuelve la columna bajo el puntero durante el arrastre (pruebas). */
  resolveFillColumnAt?: (x: number, y: number) => DropTarget | null;
  /** Abre el diálogo "Duplicar mes…" desde el encabezado del mes. */
  onDuplicateMonth?: (monthKey: MonthKey) => void;
  /** Confirmado "Vaciar mes". */
  onClearMonth?: (monthKey: MonthKey) => void;
  /** Menú "⋯" por fila; debe ser estable (useCallback). */
  renderRowMenu?: (row: RowModel) => ReactNode;
  /** Colapso de secciones, subgrupos y años (controlado; opcional). */
  viewState?: ColumnarViewState;
  onViewStateChange?: (next: ColumnarViewState) => void;
  /** "Comparar con real" (solo lectura); null/ausente = apagado. */
  comparison?: ColumnarComparison | null;
}

const SECTIONS: { id: PlanSection; label: string }[] = [
  { id: 'income', label: 'Ingresos' },
  { id: 'expense', label: 'Gastos' },
  { id: 'saving', label: 'Ahorros' },
];

const SUMMARY_GROUPS = [
  { id: 'total', label: 'Total' },
  { id: 'average', label: 'Promedio' },
] as const;

const SUBHEADER_CLASS =
  'sticky top-[4.5rem] z-30 h-9 min-w-[7rem] border-b border-r bg-muted px-2 text-right text-sm font-medium';

const byOrder = <T extends { displayOrder: number }>(a: T, b: T) =>
  a.displayOrder - b.displayOrder;

function AggregateRow({
  aggregate,
  label,
  columns,
  series,
  totals,
  paymentView,
  className,
  indent,
  collapsed,
  onToggle,
  actualByMonth,
}: {
  aggregate: string;
  label: string;
  columns: GridColumn[];
  series: Record<MonthKey, bigint> | undefined;
  totals: PlanTotals;
  paymentView: PaymentView;
  className?: string;
  indent?: boolean;
  /** undefined = no colapsable */
  collapsed?: boolean;
  onToggle?: () => void;
  /** Ingreso real por mes (solo la fila de total de Ingresos). */
  actualByMonth?: ReadonlyMap<MonthKey, number>;
}) {
  const data = rowTotalsData(totals, aggregate);
  const byPayment =
    aggregate === 'expense'
      ? totals.expenseByPayment
      : aggregate.startsWith('subgroup:')
        ? totals.bySubgroupByPayment[aggregate.slice('subgroup:'.length)]
        : undefined;
  const splitMonths = paymentView === 'split';
  return (
    <tr className={cn('bg-muted/40 font-medium', className)}>
      <th
        scope="row"
        className={cn(
          'sticky left-0 z-10 h-9 min-w-[10rem] max-w-[16rem] truncate border-b border-r bg-muted px-2 text-left text-sm font-semibold md:min-w-[14rem]',
          indent && 'pl-4'
        )}
        title={label}
      >
        <span className="flex items-center gap-1">
          {onToggle && (
            <button
              type="button"
              aria-label={`${collapsed ? 'Expandir' : 'Colapsar'} ${label}`}
              aria-expanded={!collapsed}
              onClick={onToggle}
              className="rounded p-0.5 hover:bg-background"
            >
              {collapsed ? (
                <ChevronRight className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </button>
          )}
          <span className="truncate">{label}</span>
        </span>
      </th>
      {columns.map((col) =>
        col.kind === 'year' ? (
          <YearTotalCell
            key={`y${col.year}`}
            data={data}
            year={col.year}
            paymentView={paymentView}
          />
        ) : splitMonths && byPayment ? (
          (['debit', 'credit'] as const).map((payment) => (
            <td
              key={`${col.monthKey}:${payment}`}
              data-aggregate={`${aggregate}:${payment}`}
              data-month={col.monthKey}
              data-col-month={col.monthKey}
              className="h-9 min-w-[7rem] border-b border-r px-2 text-right text-sm tabular-nums"
            >
              {formatCop(byPayment[payment][col.monthKey] ?? BigInt(0))}
            </td>
          ))
        ) : (
          <td
            key={col.monthKey}
            data-aggregate={aggregate}
            data-month={col.monthKey}
            data-col-month={col.monthKey}
            colSpan={splitMonths ? 2 : undefined}
            className="h-9 min-w-[7rem] border-b border-r px-2 text-right text-sm tabular-nums"
          >
            {formatCop(series?.[col.monthKey] ?? BigInt(0))}
            {actualByMonth?.has(col.monthKey) && (
              <div
                data-actual-income={col.monthKey}
                className="text-[11px] font-normal leading-4 text-muted-foreground"
              >
                Real: {formatCop(actualByMonth.get(col.monthKey) ?? 0)}
              </div>
            )}
          </td>
        )
      )}
      <RowTotalCells data={data} paymentView={paymentView} />
    </tr>
  );
}

export const ColumnarGrid = forwardRef<ColumnarGridHandle, ColumnarGridProps>(
  function ColumnarGrid(
    {
      monthKeys,
      rows,
      subgroups,
      cells,
      totals,
      pendingKeys,
      showHidden: showHiddenProp,
      paymentView = 'split',
      onCellChange,
      errorKeys,
      onApplyChanges,
      onUndo,
      onRedo,
      onApplyFill,
      resolveFillColumnAt,
      onDuplicateMonth,
      onClearMonth,
      renderRowMenu,
      viewState,
      onViewStateChange,
      comparison,
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement>(null);

    // "Mostrar ocultas": controlado si el padre lo pasa; si no, estado local.
    const [localShowHidden, setLocalShowHidden] = useState(false);
    const showHidden = showHiddenProp ?? localShowHidden;

    const [clearTarget, setClearTarget] = useState<MonthKey | null>(null);

    // Colapso controlado por el padre; sin padre, estado local.
    const [localView, setLocalView] = useState<ColumnarViewState>({});
    const view = viewState ?? localView;
    const changeView = (next: ColumnarViewState) => {
      if (!viewState) setLocalView(next);
      onViewStateChange?.(next);
    };
    const collapsedSections = view.collapsedSections ?? [];
    const collapsedSubgroupIds = view.collapsedSubgroupIds ?? [];
    const collapsedYears = view.collapsedYears ?? [];

    const columns = useMemo(
      () => buildColumns(monthKeys, collapsedYears),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [monthKeys, view.collapsedYears]
    );
    const visibleMonthKeys = useMemo(
      () => columns.flatMap((c) => (c.kind === 'month' ? [c.monthKey] : [])),
      [columns]
    );

    const pendingScroll = useRef<MonthKey | null>(null);
    const scrollNow = useCallback((monthKey: MonthKey) => {
      const header = containerRef.current?.querySelector<HTMLElement>(
        `[data-month-header="${monthKey}"]`
      );
      header?.scrollIntoView?.({
        behavior: 'smooth',
        inline: 'center',
        block: 'nearest',
      });
    }, []);
    // Tras expandir un año, la columna recién existe: desplazar entonces.
    useEffect(() => {
      if (pendingScroll.current !== null) {
        scrollNow(pendingScroll.current);
        pendingScroll.current = null;
      }
    }, [columns, scrollNow]);

    useImperativeHandle(ref, () => ({
      getSelection: () => nav.selected,
      scrollToMonth(monthKey) {
        const year = fromMonthKey(monthKey).year;
        if (collapsedYears.includes(year)) {
          pendingScroll.current = monthKey;
          changeView(toggleYear(view, year));
        } else {
          scrollNow(monthKey);
        }
      },
    }));

    const visibleRows = useMemo(
      () => rows.filter((r) => showHidden || !r.isHidden).sort(byOrder),
      [rows, showHidden]
    );
    const sortedSubgroups = useMemo(
      () => [...subgroups].sort(byOrder),
      [subgroups]
    );

    // Orden de pantalla de las filas editables.
    const orderedRows = useMemo(() => {
      const out: RowModel[] = [];
      for (const { id } of SECTIONS) {
        const inSection = rows.filter((r) => r.section === id).sort(byOrder);
        if (id === 'expense') {
          for (const sg of sortedSubgroups) {
            out.push(...inSection.filter((r) => r.subgroupId === sg.id));
          }
          out.push(...inSection.filter((r) => !r.subgroupId));
        } else {
          out.push(...inSection);
        }
      }
      return out;
    }, [rows, sortedSubgroups]);
    const allRowIds = useMemo(
      () => orderedRows.map((r) => r.id),
      [orderedRows]
    );
    const focusableRowIds = useMemo(
      () =>
        orderedRows
          .filter(
            (r) =>
              (showHidden || !r.isHidden) &&
              !(view.collapsedSections ?? []).includes(r.section) &&
              !(
                r.subgroupId &&
                (view.collapsedSubgroupIds ?? []).includes(r.subgroupId)
              )
          )
          .map((r) => r.id),
      [
        orderedRows,
        showHidden,
        view.collapsedSections,
        view.collapsedSubgroupIds,
      ]
    );
    const hiddenCount = useMemo(
      () => rows.filter((r) => r.isHidden).length,
      [rows]
    );

    const nav = useColumnarGridNavigation({
      containerRef,
      focusableRowIds,
      rows: orderedRows,
      paymentView,
      allRowIds,
      monthKeys: visibleMonthKeys,
      cells,
      onApplyChanges,
      onUndo,
      onRedo,
      planMonthKeys: monthKeys,
      collapsedYears,
      onApplyFill,
    });
    const { move, rangeFor } = nav;
    const fillDrag = useColumnarFillDrag({
      enabled: nav.enabled,
      containerRef,
      resolveColumnAt: resolveFillColumnAt,
      resolveDropMonth: nav.resolveFillDrop,
      onCommit: nav.commitFill,
    });
    const { startDrag } = fillDrag;
    const fillPreview = useMemo(
      () =>
        fillDrag.dragging ? nav.fillPreviewFor(fillDrag.dropMonthKey) : null,
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [fillDrag.dragging, fillDrag.dropMonthKey, nav.fillPreviewFor]
    );
    const handleAnchor =
      nav.enabled && !fillDrag.dragging ? nav.fillHandleAnchor : null;
    const handleMove = useCallback(
      (...args: Parameters<typeof move>) => move(...args),
      [move]
    );

    const renderRow = (row: RowModel, indent = false) => (
      <ColumnarRow
        key={row.id}
        row={row}
        columns={columns}
        totalsData={rowTotalsData(totals, row.id)}
        cells={cells}
        pendingKeys={pendingKeys}
        paymentView={paymentView}
        onCommit={onCellChange}
        errorKeys={errorKeys}
        selectedRange={nav.enabled ? rangeFor(row.id) : null}
        onMove={handleMove}
        renderMenu={renderRowMenu}
        indent={indent}
        comparison={row.section === 'expense' ? comparison : null}
        selectedMonthKey={nav.enabled ? nav.selectedMonthKey : null}
        fillPreview={fillPreview}
        fillHandleAt={
          handleAnchor && handleAnchor.rowId === row.id ? handleAnchor : null
        }
        onFillStart={startDrag}
      />
    );

    const negativeYear =
      totals.firstNegativeMonthKey === null
        ? null
        : fromMonthKey(totals.firstNegativeMonthKey).year;
    const splitView = paymentView === 'split';
    const yearGroups = useMemo(() => {
      const monthSpan = splitView ? 2 : 1;
      const yearSpan = splitView ? 3 : 1;
      const groups: { year: number; span: number; collapsed: boolean }[] = [];
      for (const col of columns) {
        if (col.kind === 'month') {
          const year = fromMonthKey(col.monthKey).year;
          const last = groups[groups.length - 1];
          if (last && last.year === year) last.span += monthSpan;
          else groups.push({ year, span: monthSpan, collapsed: false });
        } else {
          const last = groups[groups.length - 1];
          if (last && last.year === col.year) last.span += yearSpan;
          else
            groups.push({
              year: col.year,
              span: yearSpan,
              collapsed: col.collapsed,
            });
        }
      }
      return groups;
    }, [columns, splitView]);

    const renderMonthHeader = (mk: MonthKey) => (
      <th
        key={mk}
        scope="col"
        colSpan={splitView ? 2 : undefined}
        data-month-header={mk}
        data-col-month={mk}
        className={cn(
          'sticky top-9 z-30 h-9 min-w-[7rem] border-b border-r bg-muted px-2 text-sm font-semibold',
          splitView ? 'text-center' : 'text-right'
        )}
      >
        <div
          className={cn(
            'flex items-center gap-1',
            splitView ? 'justify-center' : 'justify-end'
          )}
        >
          {nav.enabled ? (
            <button
              type="button"
              data-month-select={mk}
              aria-label={`Seleccionar ${formatMonthLabel(mk)}`}
              aria-pressed={nav.selectedMonthKey === mk}
              className={cn(
                'rounded px-1 hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                nav.selectedMonthKey === mk && 'bg-primary/20'
              )}
              onClick={() => nav.selectMonth(mk)}
            >
              {formatMonthLabel(mk)}
            </button>
          ) : (
            <span>{formatMonthLabel(mk)}</span>
          )}
          {(onDuplicateMonth || onClearMonth) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6"
                  aria-label={`Acciones de ${formatMonthLabel(mk)}`}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {onDuplicateMonth && (
                  <DropdownMenuItem onSelect={() => onDuplicateMonth(mk)}>
                    Duplicar mes
                  </DropdownMenuItem>
                )}
                {onClearMonth && (
                  <DropdownMenuItem onSelect={() => setClearTarget(mk)}>
                    Vaciar mes
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </th>
    );

    return (
      <TooltipProvider delayDuration={300}>
        {hiddenCount > 0 && (
          <div className="mb-2 flex items-center gap-2 text-sm">
            <Switch
              id="columnar-show-hidden"
              checked={showHidden}
              onCheckedChange={setLocalShowHidden}
              disabled={showHiddenProp !== undefined}
              aria-label="Mostrar ocultas"
            />
            <Label htmlFor="columnar-show-hidden" className="font-normal">
              Mostrar ocultas ({hiddenCount})
            </Label>
          </div>
        )}
        <div
          ref={containerRef}
          data-testid="columnar-grid"
          className="max-h-[calc(100vh-16rem)] min-h-[16rem] overflow-auto rounded-md border"
        >
          <table
            role="grid"
            {...nav.tableProps}
            className="w-max min-w-full border-separate border-spacing-0"
          >
            <thead>
              <tr>
                <th
                  scope="col"
                  rowSpan={splitView ? 3 : 2}
                  className="sticky left-0 top-0 z-40 h-9 min-w-[10rem] max-w-[16rem] border-b border-r bg-muted px-2 text-left text-sm font-semibold md:min-w-[14rem]"
                >
                  Concepto
                </th>
                {yearGroups.map((g) => (
                  <th
                    key={g.year}
                    scope="colgroup"
                    colSpan={g.span}
                    data-year-header={g.year}
                    className="sticky top-0 z-30 h-9 border-b border-r bg-muted px-2 text-left text-sm font-semibold"
                  >
                    <button
                      type="button"
                      aria-label={`${g.collapsed ? 'Expandir' : 'Colapsar'} ${g.year}`}
                      aria-expanded={!g.collapsed}
                      onClick={() => changeView(toggleYear(view, g.year))}
                      className="inline-flex items-center gap-1 rounded px-1 hover:bg-background"
                    >
                      {g.collapsed ? (
                        <ChevronRight className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                      {g.year}
                    </button>
                  </th>
                ))}
                {SUMMARY_GROUPS.map(({ id, label }) => (
                  <th
                    key={id}
                    scope={splitView ? 'colgroup' : 'col'}
                    rowSpan={splitView ? undefined : 2}
                    colSpan={splitView ? 3 : undefined}
                    data-summary-header={id}
                    className={cn(
                      'sticky top-0 z-30 h-9 min-w-[7rem] border-b border-r bg-muted px-2 text-sm font-semibold',
                      splitView ? 'text-center' : 'text-right'
                    )}
                  >
                    {label}
                  </th>
                ))}
              </tr>
              <tr>
                {columns.map((col) =>
                  col.kind === 'year' ? (
                    <th
                      key={`y${col.year}`}
                      scope={splitView ? 'colgroup' : 'col'}
                      colSpan={splitView ? 3 : undefined}
                      data-year-header-total={col.year}
                      className={cn(
                        'sticky top-9 z-30 h-9 min-w-[7rem] border-b border-r bg-muted px-2 text-sm font-semibold',
                        splitView ? 'text-center' : 'text-right'
                      )}
                    >
                      <span className="inline-flex items-center justify-end gap-1">
                        {col.collapsed && negativeYear === col.year && (
                          <AlertTriangle
                            className="h-3.5 w-3.5 text-destructive"
                            aria-label="Primer mes con saldo negativo"
                          />
                        )}
                        Total {col.year}
                        {col.partial && (
                          <span className="text-[10px] font-normal text-muted-foreground">
                            (parcial)
                          </span>
                        )}
                      </span>
                    </th>
                  ) : (
                    renderMonthHeader(col.monthKey)
                  )
                )}
                {splitView &&
                  SUMMARY_GROUPS.flatMap(({ id }) =>
                    SUBCOLUMNS.map(({ slot, label }) => (
                      <th
                        key={`${id}:${slot}`}
                        scope="col"
                        rowSpan={2}
                        data-summary-subheader={`${id}:${slot}`}
                        className="sticky top-9 z-30 h-9 min-w-[7rem] border-b border-r bg-muted px-2 text-right text-sm font-semibold"
                      >
                        {label}
                      </th>
                    ))
                  )}
              </tr>
              {splitView && (
                <tr>
                  {columns.flatMap((col) =>
                    col.kind === 'year'
                      ? SUBCOLUMNS.map(({ slot, label }) => (
                          <th
                            key={`y${col.year}:${slot}`}
                            scope="col"
                            data-year-subheader={`${col.year}:${slot}`}
                            className={SUBHEADER_CLASS}
                          >
                            {label}
                          </th>
                        ))
                      : SUBCOLUMNS.slice(0, 2).map(({ slot, label }) => (
                          <th
                            key={`${col.monthKey}:${slot}`}
                            scope="col"
                            data-subcol-header={`${col.monthKey}:${slot}`}
                            className={SUBHEADER_CLASS}
                          >
                            {label}
                          </th>
                        ))
                  )}
                </tr>
              )}
            </thead>
            <tbody>
              {SECTIONS.map(({ id, label }) => {
                const sectionRows = visibleRows.filter((r) => r.section === id);
                const sectionCollapsed = collapsedSections.includes(id);
                return (
                  <SectionBlock key={id}>
                    <AggregateRow
                      aggregate={id}
                      label={label}
                      columns={columns}
                      series={totals.bySection[id]}
                      totals={totals}
                      paymentView={paymentView}
                      collapsed={sectionCollapsed}
                      onToggle={() => changeView(toggleSection(view, id))}
                      actualByMonth={
                        id === 'income' ? comparison?.incomeByMonth : undefined
                      }
                    />
                    {sectionCollapsed ? null : id === 'expense' ? (
                      <>
                        {sortedSubgroups.map((sg) => {
                          const sgCollapsed = collapsedSubgroupIds.includes(
                            sg.id
                          );
                          return (
                            <SectionBlock key={sg.id}>
                              <AggregateRow
                                aggregate={`subgroup:${sg.id}`}
                                label={sg.name}
                                columns={columns}
                                series={totals.bySubgroup[sg.id]}
                                totals={totals}
                                paymentView={paymentView}
                                className="bg-muted/20"
                                indent
                                collapsed={sgCollapsed}
                                onToggle={() =>
                                  changeView(toggleSubgroup(view, sg.id))
                                }
                              />
                              {sgCollapsed
                                ? null
                                : sectionRows
                                    .filter((r) => r.subgroupId === sg.id)
                                    .map((r) => renderRow(r, true))}
                            </SectionBlock>
                          );
                        })}
                        {sectionRows
                          .filter((r) => !r.subgroupId)
                          .map((r) => renderRow(r))}
                      </>
                    ) : (
                      sectionRows.map((r) => renderRow(r))
                    )}
                  </SectionBlock>
                );
              })}
            </tbody>
            <ColumnarTotalsFooter
              columns={columns}
              totals={totals}
              paymentView={paymentView}
            />
          </table>
        </div>
        {fillDrag.dragging && fillDrag.dropMonthKey !== null && (
          <div
            data-testid="fill-tooltip"
            role="status"
            style={{
              left: (fillDrag.pointer?.x ?? 0) + 12,
              top: (fillDrag.pointer?.y ?? 0) + 12,
            }}
            className="pointer-events-none fixed z-50 rounded bg-foreground px-2 py-1 text-xs text-background shadow"
          >
            Hasta: {formatMonthLabel(fillDrag.dropMonthKey)}
          </div>
        )}
        {nav.actionResult && (
          <div
            data-testid="action-result"
            role="status"
            className="mt-2 flex items-center justify-between gap-2 rounded-md border bg-muted/40 px-3 py-1.5 text-sm"
          >
            <span data-testid="paste-result">
              {nav.actionResult.message}
              {nav.actionResult.warning && ` · ${nav.actionResult.warning}`}
            </span>
            <Button size="sm" variant="ghost" onClick={nav.dismissActionResult}>
              Cerrar
            </Button>
          </div>
        )}
        <AlertDialog
          open={clearTarget !== null}
          onOpenChange={(open) => !open && setClearTarget(null)}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Vaciar mes</AlertDialogTitle>
              <AlertDialogDescription>
                {clearTarget !== null &&
                  `¿Vaciar ${formatMonthLabel(clearTarget)}? Todas sus celdas quedarán en 0 (incluye ${hiddenCount} filas ocultas).`}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancelar</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => {
                  if (clearTarget !== null) onClearMonth?.(clearTarget);
                  setClearTarget(null);
                }}
              >
                Vaciar
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </TooltipProvider>
    );
  }
);

function SectionBlock({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
