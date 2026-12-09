'use client';

import { useCallback, useEffect, useReducer, useRef } from 'react';
import { useToast } from '@/components/ui/use-toast';
import {
  createPaymentCompletionState,
  paymentCompletionReducer,
} from '@/lib/payment-completion-state';

const EMPTY_IDS: readonly string[] = [];

export function usePaymentCompletions(
  initialIds: string[] | undefined,
  periodId: string | undefined
) {
  const { toast } = useToast();
  const ids = initialIds ?? EMPTY_IDS;
  // Clave por contenido: una referencia nueva con los mismos ids no reinicia.
  const idsKey = [...ids].sort().join(',');

  const [state, dispatch] = useReducer(
    paymentCompletionReducer,
    ids,
    createPaymentCompletionState
  );

  // Contador monotónico que nunca se reinicia (ni al cambiar de periodo).
  const seqRef = useRef(0);
  const idsRef = useRef(ids);
  idsRef.current = ids;
  const prevPeriodRef = useRef(periodId);
  const prevKeyRef = useRef(idsKey);

  useEffect(() => {
    if (prevPeriodRef.current !== periodId) {
      prevPeriodRef.current = periodId;
      prevKeyRef.current = idsKey;
      dispatch({ type: 'resetPeriod', ids: idsRef.current });
    } else if (prevKeyRef.current !== idsKey) {
      prevKeyRef.current = idsKey;
      dispatch({ type: 'reset', ids: idsRef.current });
    }
  }, [periodId, idsKey]);

  const setCompleted = useCallback(
    (categoryId: string, completed: boolean) => {
      if (!periodId) return;
      const seq = ++seqRef.current;
      dispatch({ type: 'request', categoryId, completed, seq });

      const fail = (description: string) => {
        dispatch({ type: 'failure', categoryId, seq });
        toast({
          variant: 'destructive',
          title: 'No se pudo guardar el pago completado',
          description,
        });
      };

      fetch('/api/dashboard/payment-completions', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          category_id: categoryId,
          period_id: periodId,
          completed,
        }),
      })
        .then(async (res) => {
          if (res.ok) {
            dispatch({ type: 'success', categoryId, completed, seq });
            return;
          }
          const body = await res.json().catch(() => null);
          fail(
            typeof body?.error === 'string'
              ? body.error
              : 'Revisa tu conexión e inténtalo de nuevo'
          );
        })
        .catch(() => fail('Revisa tu conexión e inténtalo de nuevo'));
    },
    [periodId, toast]
  );

  return { completedIds: state.displayed as ReadonlySet<string>, setCompleted };
}
