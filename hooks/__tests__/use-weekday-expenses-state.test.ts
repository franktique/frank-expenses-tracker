import { act, renderHook } from '@testing-library/react';
import { useWeekdayExpensesState } from '@/hooks/use-weekday-expenses-state';
import { periods } from '@/lib/weekday-expenses/__tests__/fixtures';
import type { StoredState } from '@/lib/weekday-expenses/selection/storage';
import type { PeriodRef } from '@/types/weekday-expenses';

const [nov25, dec25, aug26, sep26, dec26] = periods;
const KEY = 'budget-tracker-weekday-expenses:main';

interface Input {
  periods: PeriodRef[];
  activePeriodId: string | null;
  periodsReady: boolean;
  today: string;
}

const input: Input = {
  periods,
  activePeriodId: aug26.id,
  periodsReady: true,
  today: '2026-12-28',
};

const mount = (props: Partial<Input> = {}) =>
  renderHook((p: Input) => useWeekdayExpensesState(p), {
    initialProps: { ...input, ...props },
  });

type Hook = ReturnType<typeof mount>;

/** Everything but the setters. */
const values = ({ result }: Hook) => {
  const { ready, view, measure, periodIds, month } = result.current;
  return { ready, view, measure, periodIds, month };
};

const stored = (key = KEY): StoredState =>
  JSON.parse(window.sessionStorage.getItem(key) as string);

const save = (state: Partial<StoredState>) =>
  window.sessionStorage.setItem(
    KEY,
    JSON.stringify({
      version: 1,
      view: 'week',
      measure: 'total',
      selectionMode: 'follow',
      periodIds: [],
      followedPeriodId: null,
      calendarMonth: null,
      ...state,
    })
  );

afterEach(() => jest.restoreAllMocks());

it('opens following the active period and stores it', () => {
  const hook = mount();

  expect(values(hook)).toEqual({
    ready: true,
    view: 'week',
    measure: 'total',
    periodIds: [aug26.id],
    month: '2026-08',
  });
  expect(stored()).toEqual({
    version: 1,
    view: 'week',
    measure: 'total',
    selectionMode: 'follow',
    periodIds: [],
    followedPeriodId: aug26.id,
    calendarMonth: null,
  });
});

it('reads the stored state before writing anything', () => {
  save({ view: 'calendar', followedPeriodId: aug26.id });
  const order: string[] = [];
  const get = window.sessionStorage.getItem;
  const set = window.sessionStorage.setItem;
  jest.spyOn(window.sessionStorage, 'getItem').mockImplementation((key) => {
    order.push('read');
    return get(key);
  });
  jest.spyOn(window.sessionStorage, 'setItem').mockImplementation((k, v) => {
    order.push('write');
    set(k, v);
  });

  const hook = mount();

  expect(order[0]).toBe('read');
  expect(hook.result.current.view).toBe('calendar');
  expect(stored().view).toBe('calendar');
});

it('neither applies transitions nor writes until periods are ready', () => {
  save({ followedPeriodId: aug26.id, calendarMonth: '2026-05' });
  const set = jest.spyOn(window.sessionStorage, 'setItem');

  const hook = mount({
    periodsReady: false,
    activePeriodId: null,
    periods: [],
  });

  expect(hook.result.current.ready).toBe(false);
  act(() => hook.result.current.setView('calendar'));
  expect(set).not.toHaveBeenCalled();

  hook.rerender(input);

  expect(values(hook)).toEqual({
    ready: true,
    view: 'week',
    measure: 'total',
    periodIds: [aug26.id],
    month: '2026-05',
  });
});

it('changes view and measure without touching periods or month', () => {
  const hook = mount();
  act(() => hook.result.current.setMonth('2026-03'));
  act(() => hook.result.current.setView('calendar'));
  act(() => hook.result.current.setMeasure('average'));

  expect(values(hook)).toEqual({
    ready: true,
    view: 'calendar',
    measure: 'average',
    periodIds: [aug26.id],
    month: '2026-03',
  });
  expect(stored()).toEqual({
    version: 1,
    view: 'calendar',
    measure: 'average',
    selectionMode: 'follow',
    periodIds: [],
    followedPeriodId: aug26.id,
    calendarMonth: '2026-03',
  });
});

it('keeps a chosen selection and repositions the month', () => {
  const hook = mount();
  act(() => hook.result.current.setMonth('2026-03'));
  act(() => hook.result.current.setPeriodIds([nov25.id, sep26.id]));

  expect(hook.result.current.periodIds).toEqual([nov25.id, sep26.id]);
  expect(hook.result.current.month).toBe('2026-09');
  expect(stored().selectionMode).toBe('custom');
  expect(stored().calendarMonth).toBeNull();

  hook.rerender({ ...input, activePeriodId: dec26.id });

  expect(hook.result.current.periodIds).toEqual([nov25.id, sep26.id]);
});

it('keeps an empty selection, with the current month', () => {
  const hook = mount();
  act(() => hook.result.current.setPeriodIds([]));

  expect(hook.result.current.periodIds).toEqual([]);
  expect(hook.result.current.month).toBe('2026-12');

  hook.unmount();
  const reloaded = mount();

  expect(reloaded.result.current.periodIds).toEqual([]);
  expect(stored().selectionMode).toBe('custom');
});

it('goes back to following the active period', () => {
  const hook = mount();
  act(() => hook.result.current.setPeriodIds([nov25.id]));
  act(() => hook.result.current.setMonth('2025-01'));
  act(() => hook.result.current.followActivePeriod());

  expect(hook.result.current.periodIds).toEqual([aug26.id]);
  expect(hook.result.current.month).toBe('2026-08');
  expect(stored().selectionMode).toBe('follow');
  expect(stored().calendarMonth).toBeNull();
});

it('repositions the month when the followed period changes', () => {
  const hook = mount();
  act(() => hook.result.current.setMonth('2026-03'));

  hook.rerender({ ...input, activePeriodId: sep26.id });

  expect(hook.result.current.periodIds).toEqual([sep26.id]);
  expect(hook.result.current.month).toBe('2026-09');
  expect(stored().followedPeriodId).toBe(sep26.id);
  expect(stored().calendarMonth).toBeNull();

  // Coming back does not restore the month left behind.
  hook.rerender(input);
  expect(hook.result.current.month).toBe('2026-08');
});

it('drops a chosen period that no longer exists', () => {
  save({
    selectionMode: 'custom',
    periodIds: [nov25.id, dec25.id],
    calendarMonth: '2026-03',
  });

  const hook = mount({ periods: [nov25, aug26] });

  expect(hook.result.current.periodIds).toEqual([nov25.id]);
  expect(hook.result.current.month).toBe('2025-11');
  expect(stored()).toEqual({
    version: 1,
    view: 'week',
    measure: 'total',
    selectionMode: 'custom',
    periodIds: [nov25.id],
    followedPeriodId: null,
    calendarMonth: null,
  });
});

it('follows again when every chosen period disappears', () => {
  save({
    selectionMode: 'custom',
    periodIds: [dec25.id],
    calendarMonth: '2026-03',
  });

  const hook = mount({ periods: [aug26, sep26] });

  expect(hook.result.current.periodIds).toEqual([aug26.id]);
  expect(hook.result.current.month).toBe('2026-08');
  expect(stored()).toEqual({
    version: 1,
    view: 'week',
    measure: 'total',
    selectionMode: 'follow',
    periodIds: [],
    followedPeriodId: aug26.id,
    calendarMonth: null,
  });
});

it('keeps the same selection reference while its content is the same', () => {
  const hook = mount();
  const first = hook.result.current.periodIds;

  hook.rerender({ ...input, periods: periods.map((p) => ({ ...p })) });
  act(() => hook.result.current.setMonth('2026-02'));

  expect(hook.result.current.periodIds).toBe(first);
});

it('navigating months does not touch the selection', () => {
  const hook = mount();
  act(() => hook.result.current.setPeriodIds([nov25.id, aug26.id]));
  const chosen = hook.result.current.periodIds;
  act(() => hook.result.current.setMonth('2024-01'));

  expect(hook.result.current.month).toBe('2024-01');
  expect(hook.result.current.periodIds).toBe(chosen);
});

it('restores everything after a reload', () => {
  const hook = mount();
  act(() => hook.result.current.setView('calendar'));
  act(() => hook.result.current.setMeasure('average'));
  act(() => hook.result.current.setPeriodIds([nov25.id, sep26.id]));
  act(() => hook.result.current.setMonth('2026-04'));
  hook.unmount();

  expect(values(mount())).toEqual({
    ready: true,
    view: 'calendar',
    measure: 'average',
    periodIds: [nov25.id, sep26.id],
    month: '2026-04',
  });
});

it('keeps two instances with different keys apart', () => {
  const main = mount();
  act(() => main.result.current.setMeasure('average'));
  const original = Object.getOwnPropertyDescriptor(window, 'parent')!;
  Object.defineProperty(window, 'parent', {
    configurable: true,
    value: { frames: { length: 1, 0: window } },
  });

  try {
    const panel = mount();
    act(() => panel.result.current.setView('calendar'));
    act(() => main.result.current.setMonth('2026-01'));

    expect(values(panel)).toEqual({
      ready: true,
      view: 'calendar',
      measure: 'total',
      periodIds: [aug26.id],
      month: '2026-08',
    });
    expect(values(main)).toEqual({
      ready: true,
      view: 'week',
      measure: 'average',
      periodIds: [aug26.id],
      month: '2026-01',
    });
    expect(stored('budget-tracker-weekday-expenses:panel-0').view).toBe(
      'calendar'
    );
    expect(stored().view).toBe('week');
  } finally {
    Object.defineProperty(window, 'parent', original);
  }
});
