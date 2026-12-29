'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  EXCLUSION_STORAGE_KEY,
  readExcludedIds,
  writeExcludedIds,
} from '@/lib/weekday-expenses/exclusion/storage';
import type { CategoryRef } from '@/types/weekday-expenses';

export interface ExcludedCategories {
  /** Stored exclusions read. */
  ready: boolean;
  /** Excluded categories that exist; same reference while unchanged. */
  excludedIds: string[];
  setExcludedIds(ids: string[]): void;
}

export function useExcludedCategories(
  categories: CategoryRef[]
): ExcludedCategories {
  // `null` until read: the server render has no access to the storage.
  const [stored, setStored] = useState<string[] | null>(null);

  useEffect(() => {
    setStored(readExcludedIds());
    // Another tab or split panel changed them; `key` is null on a clear.
    const sync = (event: StorageEvent) => {
      if (event.key === null || event.key === EXCLUSION_STORAGE_KEY) {
        setStored(readExcludedIds());
      }
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  const effective = (stored ?? [])
    .filter((id) => categories.some((category) => category.id === id))
    .sort()
    .join(',');
  const excludedIds = useMemo(
    () => (effective ? effective.split(',') : []),
    [effective]
  );

  const setExcludedIds = useCallback((ids: string[]) => {
    writeExcludedIds(ids);
    setStored(ids);
  }, []);

  return { ready: stored !== null, excludedIds, setExcludedIds };
}
