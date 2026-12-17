import { act, renderHook } from '@testing-library/react';
import { useProjectionEditor } from '../use-projection-editor';

describe('useProjectionEditor', () => {
  it('starts with no amounts and no target error', () => {
    const { result } = renderHook(() => useProjectionEditor());
    expect(result.current.breakdown.totals).toEqual({
      monthly: null,
      weekly: null,
      daily: null,
      hourly: null,
    });
    expect(result.current.validation.fieldErrors).toEqual({});
  });

  it('recomputes the breakdown synchronously on each target change', () => {
    const { result } = renderHook(() => useProjectionEditor());
    act(() => result.current.changeTarget('10.000.000'));
    expect(result.current.breakdown.totals).toEqual({
      monthly: 10_000_000,
      weekly: 2_500_000,
      daily: 500_000,
      hourly: 62_500,
    });
  });

  it('recomputes on calendar changes and reports invalid input', () => {
    const { result } = renderHook(() => useProjectionEditor());
    act(() => result.current.changeTarget('10.000.000'));
    act(() => result.current.changeCalendar('daysPerWeek', '6'));
    expect(result.current.breakdown.totals.daily).toBe(416_667);
    act(() => result.current.changeTarget('1.5'));
    expect(result.current.validation.fieldErrors.target?.code).toBe(
      'TARGET_FORMAT'
    );
    expect(result.current.breakdown.totals.monthly).toBeNull();
  });

  it('keeps derived values referentially stable when nothing changed', () => {
    const { result, rerender } = renderHook(() => useProjectionEditor());
    act(() => result.current.changeTarget('10.000.000'));
    const { breakdown, validation } = result.current;
    rerender();
    expect(result.current.breakdown).toBe(breakdown);
    expect(result.current.validation).toBe(validation);
  });

  it('reformats a valid target on blur', () => {
    const { result } = renderHook(() => useProjectionEditor());
    act(() => result.current.changeTarget('10000000'));
    act(() => result.current.blurTarget());
    expect(result.current.draft.target).toBe('$ 10.000.000');
  });

  it('does not call the network while editing', () => {
    const fetchSpy = jest.fn();
    const original = global.fetch;
    global.fetch = fetchSpy as unknown as typeof fetch;
    const { result } = renderHook(() => useProjectionEditor());
    act(() => result.current.changeTarget('10.000.000'));
    global.fetch = original;
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
