import { BUSINESS_PROJECTION_LIMITS } from '@/types/business-projections';
import type { IncomeStream, SplitMode } from '@/types/business-projections';

/**
 * Equal pre-fill in percent: floor(10000 / n) hundredths each, the remainder
 * goes to the last stream (3 streams → 33,33 / 33,33 / 33,34).
 */
export function equalSplitPercentages(count: number): number[] {
  if (count <= 0) {
    return [];
  }
  const base = Math.floor(10_000 / count);
  const last = 10_000 - base * (count - 1);
  return Array.from(
    { length: count },
    (_, i) => (i === count - 1 ? last : base) / 100
  );
}

/** equal → percentage pre-fills; percentage → equal discards percentages. */
export function switchSplitMode(
  streams: IncomeStream[],
  mode: SplitMode
): IncomeStream[] {
  if (mode === 'percentage') {
    const percentages = equalSplitPercentages(streams.length);
    return streams.map((stream, i) => ({
      ...stream,
      percentage: percentages[i],
    }));
  }
  return streams.map((stream) => ({ ...stream, percentage: null }));
}

/** A new stream starts at 0 % in percentage mode; equal shares are implicit. */
export function addStream(
  streams: IncomeStream[],
  mode: SplitMode,
  name: string
): IncomeStream[] {
  if (streams.length >= BUSINESS_PROJECTION_LIMITS.STREAMS_MAX) {
    return streams;
  }
  return [
    ...streams,
    { name, percentage: mode === 'percentage' ? 0 : null, calendar: null },
  ];
}

/** Never removes the last stream; other percentages are left as they are. */
export function removeStream(
  streams: IncomeStream[],
  index: number
): IncomeStream[] {
  if (
    streams.length <= BUSINESS_PROJECTION_LIMITS.STREAMS_MIN ||
    index < 0 ||
    index >= streams.length
  ) {
    return streams;
  }
  return streams.filter((_, i) => i !== index);
}
