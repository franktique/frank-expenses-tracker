'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MonthGrid } from '@/components/weekday-expenses/calendar/month-grid';
import { LoadState } from '@/components/weekday-expenses/shared/load-state';
import { NoticesBlock } from '@/components/weekday-expenses/shared/notices-block';
import { useLatestFetch } from '@/hooks/use-latest-fetch';
import { calendarUrl } from '@/lib/weekday-expenses/api-client';
import {
  buildMonthGrid,
  calendarPhrase,
} from '@/lib/weekday-expenses/calendar/grid';
import {
  addMonths,
  capitalizeFirst,
  clampMonth,
  formatMonth,
} from '@/lib/weekday-expenses/dates';
import {
  excludedCategoriesNotice,
  otherMonthPeriodNotice,
  transfersNotice,
} from '@/lib/weekday-expenses/notices';
import type { CalendarResponse, DetailRequest } from '@/types/weekday-expenses';

interface CalendarViewProps {
  month: string;
  excludedCategoryIds?: string[];
  onMonthChange: (month: string) => void;
  onOpenDetail: (request: DetailRequest) => void;
}

export function CalendarView({
  month: requestedMonth,
  excludedCategoryIds,
  onMonthChange,
  onOpenDetail,
}: CalendarViewProps) {
  // A period can belong to a year that cannot be queried.
  const month = clampMonth(requestedMonth);
  const result = useLatestFetch<CalendarResponse>(
    calendarUrl(month, excludedCategoryIds)
  );

  const monthButton = (
    label: string,
    step: number,
    Icon: typeof ChevronLeft
  ) => {
    const target = addMonths(month, step);
    const blocked = clampMonth(target) !== target;
    return (
      <Button
        variant="outline"
        size="icon"
        className="hover:bg-muted hover:text-foreground aria-disabled:opacity-50"
        aria-label={label}
        // Not `disabled`: a disabled button loses the focus.
        aria-disabled={blocked}
        onClick={() => {
          if (!blocked) onMonthChange(target);
        }}
      >
        <Icon aria-hidden="true" />
      </Button>
    );
  };

  const content = () => {
    if (result.status === 'error') {
      return <LoadState status="error" onRetry={result.retry} />;
    }
    if (result.status !== 'success') return <LoadState status="loading" />;

    const grid = buildMonthGrid(month, result.data.days);
    const { transfers, excluded, otherMonthPeriod } = result.data.notices;
    return (
      <>
        <p data-testid="calendar-phrase" className="font-medium">
          {calendarPhrase(grid)}
        </p>
        <MonthGrid
          grid={grid}
          onSelectDate={(date) => onOpenDetail({ scope: 'date', date })}
        />
        <NoticesBlock
          notices={[
            transfersNotice(transfers),
            excludedCategoriesNotice(excluded),
            otherMonthPeriodNotice(otherMonthPeriod),
          ].filter((notice): notice is string => notice !== null)}
        />
      </>
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        {monthButton('Mes anterior', -1, ChevronLeft)}
        <h2 aria-live="polite" className="text-lg font-semibold">
          {capitalizeFirst(formatMonth(month))}
        </h2>
        {monthButton('Mes siguiente', 1, ChevronRight)}
      </div>
      {content()}
    </div>
  );
}
