'use client';

import { useCallback, useMemo, useState } from 'react';
import { computeBreakdown } from '@/lib/business-projections/calculate';
import {
  addDraftStream,
  blurTarget,
  createInitialDraft,
  removeDraftStream,
  renameDraftStream,
  setCalendarField,
  setName,
  setSplitMode,
  setStreamCalendarField,
  setStreamOwnCalendar,
  setStreamPercentage,
  setTarget,
  toBreakdownInput,
} from '@/lib/business-projections/draft';
import type {
  CalendarField,
  ProjectionDraft,
  StreamCalendarField,
} from '@/lib/business-projections/draft';
import type { SplitMode } from '@/types/business-projections';
import { validateDraft } from '@/lib/business-projections/validate';

/**
 * Draft state plus the derived breakdown and validation. Both are memoized
 * on the draft, recompute synchronously on each change and never touch the
 * network.
 */
export function useProjectionEditor(initial?: ProjectionDraft) {
  const [draft, setDraft] = useState<ProjectionDraft>(
    () => initial ?? createInitialDraft()
  );

  const breakdown = useMemo(
    () => computeBreakdown(toBreakdownInput(draft)),
    [draft]
  );
  const validation = useMemo(() => validateDraft(draft), [draft]);

  const changeName = useCallback(
    (name: string) => setDraft((current) => setName(current, name)),
    []
  );
  /** Replace the whole draft (after a save or a reload from the server). */
  const replaceDraft = useCallback(
    (next: ProjectionDraft) => setDraft(next),
    []
  );
  const changeTarget = useCallback(
    (text: string) => setDraft((current) => setTarget(current, text)),
    []
  );
  const blurTargetField = useCallback(
    () => setDraft((current) => blurTarget(current)),
    []
  );
  const changeCalendar = useCallback(
    (field: CalendarField, text: string) =>
      setDraft((current) => setCalendarField(current, field, text)),
    []
  );

  const addStream = useCallback(
    () => setDraft((current) => addDraftStream(current)),
    []
  );
  const removeStream = useCallback(
    (index: number) => setDraft((current) => removeDraftStream(current, index)),
    []
  );
  const renameStream = useCallback(
    (index: number, name: string) =>
      setDraft((current) => renameDraftStream(current, index, name)),
    []
  );
  const changePercentage = useCallback(
    (index: number, text: string) =>
      setDraft((current) => setStreamPercentage(current, index, text)),
    []
  );
  const changeSplitMode = useCallback(
    (mode: SplitMode) => setDraft((current) => setSplitMode(current, mode)),
    []
  );

  const toggleOwnCalendar = useCallback(
    (index: number, enabled: boolean) =>
      setDraft((current) => setStreamOwnCalendar(current, index, enabled)),
    []
  );
  const changeStreamCalendar = useCallback(
    (index: number, field: StreamCalendarField, text: string) =>
      setDraft((current) =>
        setStreamCalendarField(current, index, field, text)
      ),
    []
  );

  return {
    draft,
    breakdown,
    validation,
    changeName,
    replaceDraft,
    changeTarget,
    blurTarget: blurTargetField,
    changeCalendar,
    addStream,
    removeStream,
    renameStream,
    changePercentage,
    changeSplitMode,
    toggleOwnCalendar,
    changeStreamCalendar,
  };
}
