'use client';

import { LoadState } from '@/components/weekday-expenses/shared/load-state';
import { NoticesBlock } from '@/components/weekday-expenses/shared/notices-block';
import { PeriodBreakdown } from '@/components/weekday-expenses/week/period-breakdown';
import { WeekdayList } from '@/components/weekday-expenses/week/weekday-list';
import { useLatestFetch } from '@/hooks/use-latest-fetch';
import { summaryUrl } from '@/lib/weekday-expenses/api-client';
import { buildWeekViewModel } from '@/lib/weekday-expenses/week/view-model';
import type {
  DetailRequest,
  Measure,
  SummaryResponse,
} from '@/types/weekday-expenses';

export interface WeekViewProps {
  periodIds: string[];
  measure: Measure;
  onOpenDetail: (request: DetailRequest) => void;
}

export function WeekView({ periodIds, measure, onOpenDetail }: WeekViewProps) {
  const summary = useLatestFetch<SummaryResponse>(
    periodIds.length ? summaryUrl(periodIds) : null
  );

  if (summary.status === 'idle') return <p>Elige al menos un periodo</p>;
  if (summary.status === 'loading') return <LoadState status="loading" />;
  if (summary.status === 'error') {
    return <LoadState status="error" onRetry={summary.retry} />;
  }

  const { data } = summary;
  const { phrase, days, notices } = buildWeekViewModel(data, measure);

  return (
    <div className="space-y-4">
      <p className="text-lg font-semibold">{phrase}</p>
      <WeekdayList
        days={days}
        onSelect={({ weekday, occurrences }) =>
          onOpenDetail(
            measure === 'total'
              ? { scope: 'weekday', weekday, periodIds, measure }
              : {
                  scope: 'weekday',
                  weekday,
                  periodIds,
                  measure,
                  asOf: data.today,
                  occurrences,
                }
          )
        }
      />
      <NoticesBlock notices={notices} />
      <PeriodBreakdown summary={data} measure={measure} />
    </div>
  );
}
