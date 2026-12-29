import { periodMonthKey } from '@/lib/weekday-expenses/dates';
import type { CalendarResponse } from '@/types/weekday-expenses';
import { addCounted } from './cents';
import type { CalendarGroup } from './queries';

export function buildCalendar(
  month: string,
  groups: CalendarGroup[]
): CalendarResponse {
  const days = new Map<string, CalendarResponse['days'][number]>();
  const notices: CalendarResponse['notices'] = {
    transfers: { count: 0, amountCents: 0 },
    excluded: { count: 0, amountCents: 0 },
    otherMonthPeriod: { count: 0, amountCents: 0 },
  };

  for (const group of groups) {
    if (group.isTransfer) {
      addCounted(notices.transfers, group);
      continue;
    }
    if (group.isExcluded) {
      addCounted(notices.excluded, group);
      continue;
    }
    if (periodMonthKey(group.periodMonth) !== month) {
      addCounted(notices.otherMonthPeriod, group);
    }
    const day = days.get(group.date) ?? {
      date: group.date,
      count: 0,
      amountCents: 0,
    };
    addCounted(day, group);
    days.set(group.date, day);
  }

  return {
    month,
    days: Array.from(days.values()).sort((a, b) =>
      a.date.localeCompare(b.date)
    ),
    notices,
  };
}
