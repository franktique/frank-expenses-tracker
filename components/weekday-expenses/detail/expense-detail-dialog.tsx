'use client';

import { useEffect, useRef, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { LoadState } from '@/components/weekday-expenses/shared/load-state';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  capitalizeFirst,
  formatLongDate,
  WEEKDAY_NAMES,
  WEEKDAY_PLURALS,
} from '@/lib/weekday-expenses/dates';
import {
  averagePesos,
  centsToPesos,
  formatPesos,
} from '@/lib/weekday-expenses/money';
import type {
  CategoryTotal,
  DetailRequest,
  ItemsResponse,
} from '@/types/weekday-expenses';
import { useExpenseItems, type ExpenseItems } from './use-expense-items';

interface ExpenseDetailDialogProps {
  request: DetailRequest | null;
  onClose: () => void;
}

const HOVER = 'hover:bg-muted hover:text-foreground';

const PAGE_SIZE = 100;

const money = (cents: number) => formatPesos(centsToPesos(cents));

const countText = (count: number) =>
  `${count} ${count === 1 ? 'gasto' : 'gastos'}`;

function Summary({
  request,
  data,
}: {
  request: DetailRequest;
  data: ItemsResponse;
}) {
  let average: string | null = null;
  if (request.scope === 'weekday' && request.measure === 'average') {
    const { occurrences, weekday } = request;
    const pesos = averagePesos(data.amountCents, occurrences);
    const names = occurrences === 1 ? WEEKDAY_NAMES : WEEKDAY_PLURALS;
    if (pesos !== null) {
      average = `${occurrences} ${names[weekday]} · ${formatPesos(pesos)} en promedio`;
    }
  }

  return (
    <div>
      <p data-testid="detail-summary" className="font-medium">
        {countText(data.count)} · {money(data.amountCents)}
      </p>
      {average && (
        <p data-testid="detail-average" className="text-sm">
          {average}
        </p>
      )}
    </div>
  );
}

function ItemList({
  items: { data, more, loadMore },
  emptyText,
}: {
  items: Extract<ExpenseItems, { status: 'success' }>;
  emptyText: string;
}) {
  const progress = useRef<HTMLParagraphElement>(null);
  const askedForMore = useRef(false);
  const complete = data.nextOffset === null;

  // The button goes away with the last page; focus must not be lost with it.
  useEffect(() => {
    if (complete && askedForMore.current) progress.current?.focus();
  }, [complete]);

  if (data.items.length === 0) return <p>{emptyText}</p>;

  return (
    <>
      <ul className="divide-y">
        {data.items.map((item) => (
          <li key={item.id} className="py-2">
            <div className="flex justify-between gap-3">
              <span className="min-w-0 break-words">{item.description}</span>
              <span className="shrink-0 font-medium">
                {money(item.amountCents)}
              </span>
            </div>
            <div className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
              <span>{formatLongDate(item.date)}</span>
              <span>{item.periodName}</span>
              <span>{item.categoryName}</span>
            </div>
          </li>
        ))}
      </ul>
      {/* Only a list that needs pages has progress to announce. */}
      {data.count > PAGE_SIZE && (
        <p
          ref={progress}
          role="status"
          tabIndex={-1}
          className="text-sm text-muted-foreground"
        >
          {data.items.length} de {data.count} gastos
        </p>
      )}
      {!complete && (
        <div className="flex flex-wrap items-center gap-3">
          {/* Never disabled: a disabled button loses the focus. */}
          <Button
            variant="outline"
            className={HOVER}
            aria-disabled={more === 'loading'}
            onClick={() => {
              askedForMore.current = true;
              loadMore();
            }}
          >
            Mostrar más
          </Button>
          {more === 'error' && (
            <p role="alert" className="text-sm">
              No se pudieron cargar los gastos
            </p>
          )}
        </div>
      )}
    </>
  );
}

function CategoryList({ categories }: { categories: CategoryTotal[] }) {
  return (
    <ul aria-label="Totales por categoría" className="divide-y">
      {categories.map((category) => (
        <li key={category.categoryId} className="py-2">
          <div className="flex justify-between gap-3">
            <span className="min-w-0 break-words">{category.categoryName}</span>
            <span className="shrink-0 font-medium">
              {money(category.amountCents)}
            </span>
          </div>
          <span className="text-sm text-muted-foreground">
            {countText(category.count)}
          </span>
        </li>
      ))}
    </ul>
  );
}

function emptyText(request: DetailRequest): string {
  const text =
    request.scope === 'weekday' && request.measure === 'average'
      ? 'No hay gastos para promediar en las fechas transcurridas'
      : 'No hay gastos confirmados';
  return request.excludedCategoryIds?.length
    ? `${text} fuera de las categorías excluidas`
    : text;
}

function DetailBody({ request }: { request: DetailRequest }) {
  const items = useExpenseItems(request);
  const [grouped, setGrouped] = useState(false);

  if (items.status === 'loading') return <LoadState status="loading" />;
  if (items.status === 'error') {
    return <LoadState status="error" onRetry={items.retry} />;
  }
  return (
    <>
      <Summary request={request} data={items.data} />
      {items.data.count > 0 && (
        <Button
          variant="outline"
          size="sm"
          className={`self-start ${HOVER}`}
          onClick={() => setGrouped(!grouped)}
        >
          {grouped ? 'Ver detalle' : 'Agrupar por categoría'}
        </Button>
      )}
      {grouped && items.data.count > 0 ? (
        <CategoryList categories={items.data.categories} />
      ) : (
        // An average leaves confirmed expenses out, so an empty list there
        // does not mean that there are none.
        <ItemList items={items} emptyText={emptyText(request)} />
      )}
    </>
  );
}

export function ExpenseDetailDialog({
  request,
  onClose,
}: ExpenseDetailDialogProps) {
  const origin = useRef<Element | null>(null);

  return (
    <Dialog
      open={request !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {request && (
        <DialogPortal>
          <DialogOverlay />
          {/* The shared `DialogContent` labels its close button in English. */}
          <DialogPrimitive.Content
            lang="es"
            aria-describedby={undefined}
            className="fixed left-[50%] top-[50%] z-50 flex max-h-[90vh] w-[calc(100%-1rem)] max-w-lg translate-x-[-50%] translate-y-[-50%] flex-col gap-4 overflow-y-auto rounded-lg border bg-background p-4 shadow-lg sm:p-6"
            // There is no trigger, so Radix cannot return the focus itself.
            onOpenAutoFocus={() => {
              origin.current = document.activeElement;
            }}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              const element = origin.current;
              if (element instanceof HTMLElement && element.isConnected) {
                element.focus();
              }
            }}
          >
            <DialogTitle className="pr-10">
              {request.scope === 'date'
                ? formatLongDate(request.date)
                : capitalizeFirst(WEEKDAY_NAMES[request.weekday])}
            </DialogTitle>
            <DetailBody request={request} />
            <DialogPrimitive.Close asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label="Cerrar"
                className={`absolute right-2 top-2 ${HOVER}`}
              >
                <X aria-hidden="true" />
              </Button>
            </DialogPrimitive.Close>
          </DialogPrimitive.Content>
        </DialogPortal>
      )}
    </Dialog>
  );
}
