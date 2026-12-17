'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { putCells } from '@/lib/columnar-plan/api-client';
import { cellKey } from '@/lib/columnar-plan/cell-key';
import type { PaymentType } from '@/types/columnar-plan';

export { cellKey };

export type AutosaveStatus = 'idle' | 'saving' | 'saved' | 'error';

export interface CellChange {
  rowId: string;
  monthKey: number;
  paymentType: PaymentType;
  amount: string;
}

const DEBOUNCE_MS = 400;
const BACKOFF_BASE_MS = 1000;
const BACKOFF_MAX_MS = 30000;
const CHANNEL_NAME = 'columnar-plan';

/** Solo red (sin status), 5xx y 429 se reintentan; 4xx son definitivos. */
function classifyError(e: unknown): 'retry' | 'conflict' | 'fatal' {
  const status = (e as { status?: unknown } | null)?.status;
  if (typeof status !== 'number' || status === 0) return 'retry';
  if (status === 409) return 'conflict';
  if (status === 429 || status >= 500) return 'retry';
  return 'fatal';
}

interface Options {
  planId: string;
  initialRevision?: number;
}

/**
 * Cola de guardado por (rowId, monthKey, paymentType) con debounce, reintentos con
 * backoff exponencial y detección de cambios hechos por otra instancia
 * (R5, R10).
 */
export function useColumnarAutosave({ planId, initialRevision = 0 }: Options) {
  const queueRef = useRef(new Map<string, CellChange>());
  const revisionRef = useRef(initialRevision);
  const inflightRef = useRef<Promise<boolean> | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const attemptsRef = useRef(0);
  const channelRef = useRef<BroadcastChannel | null>(null);
  const instanceIdRef = useRef('');
  if (!instanceIdRef.current) {
    instanceIdRef.current = `${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2)}`;
  }
  const mountedRef = useRef(true);

  const [status, setStatus] = useState<AutosaveStatus>('idle');
  const [pendingKeys, setPendingKeys] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  const [revision, setRevisionState] = useState(initialRevision);
  const [conflict, setConflict] = useState(false);
  const [errorKeys, setErrorKeys] = useState<ReadonlySet<string>>(
    () => new Set()
  );
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const syncPending = useCallback(() => {
    setPendingKeys(new Set(queueRef.current.keys()));
  }, []);

  /** Monótona: una respuesta fuera de orden no hace retroceder la revisión. */
  const setRevision = useCallback((value: number) => {
    if (value <= revisionRef.current) return;
    revisionRef.current = value;
    setRevisionState(value);
  }, []);

  /** Fija la revisión tal cual (carga o recarga del plan del servidor). */
  const resetRevision = useCallback((value: number) => {
    revisionRef.current = value;
    setRevisionState(value);
  }, []);

  /** Avisa a las otras instancias del plan de una escritura exitosa. */
  const publishRevision = useCallback(
    (value: number) => {
      channelRef.current?.postMessage({
        planId,
        revision: value,
        instanceId: instanceIdRef.current,
      });
    },
    [planId]
  );

  // Mientras hay una petición estructural en vuelo, los flush de celdas
  // esperan: así no usan una revisión que está por quedar obsoleta (R10).
  const holdRef = useRef(0);
  const holdWaitersRef = useRef<(() => void)[]>([]);

  const hold = useCallback(() => {
    holdRef.current += 1;
  }, []);

  const release = useCallback(() => {
    holdRef.current = Math.max(0, holdRef.current - 1);
    if (holdRef.current > 0) return;
    const waiters = holdWaitersRef.current;
    holdWaitersRef.current = [];
    waiters.forEach((resolve) => resolve());
  }, []);

  const clearTimers = useCallback(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (retryRef.current) clearTimeout(retryRef.current);
    debounceRef.current = null;
    retryRef.current = null;
  }, []);

  const flushRef = useRef<() => Promise<boolean>>(async () => true);

  const send = useCallback(async (): Promise<boolean> => {
    const batch = Array.from(queueRef.current.values());
    setStatus('saving');
    const promise = (async () => {
      try {
        const res = await putCells(planId, {
          baseRevision: revisionRef.current,
          changes: batch,
        });
        for (const change of batch) {
          const key = cellKey(
            change.rowId,
            change.monthKey,
            change.paymentType
          );
          // Si cambió mientras se enviaba, sigue pendiente.
          if (queueRef.current.get(key) === change) {
            queueRef.current.delete(key);
          }
        }
        attemptsRef.current = 0;
        setRevision(res.revision);
        if (res.conflict) setConflict(true);
        publishRevision(res.revision);
        if (mountedRef.current) {
          syncPending();
          setStatus(queueRef.current.size === 0 ? 'saved' : 'saving');
        }
        return true;
      } catch (e) {
        const kind = classifyError(e);
        if (kind === 'conflict') {
          if (mountedRef.current) {
            setConflict(true);
            setStatus('error');
          }
          return false;
        }
        if (kind === 'fatal') {
          // 400/404: el lote no se reintenta; sus celdas quedan en error.
          const failed = new Set<string>();
          for (const change of batch) {
            const key = cellKey(
              change.rowId,
              change.monthKey,
              change.paymentType
            );
            failed.add(key);
            if (queueRef.current.get(key) === change) {
              queueRef.current.delete(key);
            }
          }
          if (mountedRef.current) {
            setErrorKeys((prev) => new Set([...Array.from(prev), ...failed]));
            setErrorMessage(
              e instanceof Error && e.message
                ? e.message
                : 'No se pudo guardar el cambio'
            );
            syncPending();
            setStatus('error');
          }
          return false;
        }
        attemptsRef.current += 1;
        if (mountedRef.current) {
          setStatus('error');
          const delay = Math.min(
            BACKOFF_BASE_MS * 2 ** (attemptsRef.current - 1),
            BACKOFF_MAX_MS
          );
          if (retryRef.current) clearTimeout(retryRef.current);
          retryRef.current = setTimeout(() => {
            retryRef.current = null;
            void flushRef.current();
          }, delay);
        }
        return false;
      }
    })();
    inflightRef.current = promise;
    try {
      return await promise;
    } finally {
      inflightRef.current = null;
    }
  }, [planId, setRevision, publishRevision, syncPending]);

  const flush = useCallback(
    async (opts: { bypassHold?: boolean } = {}): Promise<boolean> => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = null;
      while (queueRef.current.size > 0) {
        if (holdRef.current > 0 && !opts.bypassHold) {
          await new Promise<void>((resolve) =>
            holdWaitersRef.current.push(resolve)
          );
          continue;
        }
        if (inflightRef.current) {
          await inflightRef.current;
          continue;
        }
        if (retryRef.current) clearTimeout(retryRef.current);
        retryRef.current = null;
        const ok = await send();
        if (!ok) return false;
      }
      return true;
    },
    [send]
  );
  flushRef.current = () => flush();

  const enqueue = useCallback(
    (changes: CellChange[], opts: { immediate?: boolean } = {}) => {
      if (changes.length === 0) return;
      for (const change of changes) {
        queueRef.current.set(
          cellKey(change.rowId, change.monthKey, change.paymentType),
          change
        );
      }
      setErrorKeys((prev) => {
        if (prev.size === 0) return prev;
        const next = new Set(prev);
        for (const c of changes)
          next.delete(cellKey(c.rowId, c.monthKey, c.paymentType));
        if (next.size === 0) setErrorMessage(null);
        return next.size === prev.size ? prev : next;
      });
      syncPending();
      if (opts.immediate) {
        void flush();
        return;
      }
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        debounceRef.current = null;
        void flush();
      }, DEBOUNCE_MS);
    },
    [flush, syncPending]
  );

  /** Descarta la cola y los errores (tras recargar el plan del servidor). */
  const reset = useCallback(() => {
    clearTimers();
    queueRef.current.clear();
    attemptsRef.current = 0;
    setErrorKeys(new Set());
    setErrorMessage(null);
    syncPending();
    setStatus('idle');
  }, [clearTimers, syncPending]);

  const dismissError = useCallback(() => {
    setErrorKeys(new Set());
    setErrorMessage(null);
    setStatus((s) =>
      s === 'error' && queueRef.current.size === 0 ? 'idle' : s
    );
  }, []);

  const clearConflict = useCallback(() => setConflict(false), []);
  const markConflict = useCallback(() => setConflict(true), []);
  const getRevision = useCallback(() => revisionRef.current, []);
  const getPendingCount = useCallback(() => queueRef.current.size, []);

  // Reintento al volver la conexión.
  useEffect(() => {
    const onOnline = () => {
      if (queueRef.current.size > 0) void flushRef.current();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, []);

  // Aviso del navegador si se cierra con cambios sin guardar.
  const hasPending = pendingKeys.size > 0;
  useEffect(() => {
    if (!hasPending) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [hasPending]);

  // Otras instancias montadas del mismo plan (pestañas / split-view).
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(CHANNEL_NAME);
    channelRef.current = channel;
    channel.onmessage = (event: MessageEvent) => {
      const msg = event.data as {
        planId?: string;
        revision?: number;
        instanceId?: string;
      } | null;
      if (
        msg &&
        msg.planId === planId &&
        msg.instanceId !== instanceIdRef.current &&
        typeof msg.revision === 'number' &&
        msg.revision > revisionRef.current
      ) {
        setConflict(true);
      }
    };
    return () => {
      channel.close();
      channelRef.current = null;
    };
  }, [planId]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      clearTimers();
    };
  }, [clearTimers]);

  return {
    status,
    pendingKeys,
    revision,
    conflict,
    errorKeys,
    errorMessage,
    reset,
    dismissError,
    enqueue,
    flush,
    setRevision,
    resetRevision,
    publishRevision,
    hold,
    release,
    getPendingCount,
    clearConflict,
    markConflict,
    getRevision,
  };
}
