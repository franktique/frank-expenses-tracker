'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useBudget } from '@/context/budget-context';
import type { ExpenseChange, BankExpense } from '@/lib/card-statements/fixes';
import type {
  FixType,
  StoredDecision,
  ReconciliationResponse,
} from '@/types/card-statements';

export type Status = 'loading' | 'ready' | 'missing_tables' | 'error';

/** Un gasto por crear y el cobro (`extracto#llave`) que lo pide. */
export interface ExpenseRequest {
  line: string;
  expense: NewExpense;
}

/** Un arreglo ya hecho sobre un cobro: qué se cambió y cómo era antes. */
export interface AppliedFix {
  statementId: string;
  key: string;
  fixType: FixType;
  expenseId: string | null;
  /** Lo que el gasto tenía antes; sirve para deshacer. */
  before: ExpenseChange | null;
}

export interface CreatedExpenses {
  ids: string[];
  /** Qué cobro pidió cada gasto nuevo. */
  created: { line: string; id: string }[];
  /** Cobros que ya quedaron con gasto. */
  ready: string[];
  error: string | null;
}

export interface NewExpense extends BankExpense {
  category_id: string;
  period_id: string;
  description: string;
}

const NO_CONNECTION = 'Se cortó la conexión. Intenta otra vez.';

async function request(url: string, method: string, body?: unknown) {
  const res = await fetch(url, {
    method: method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  }).catch(() => {
    throw new Error(NO_CONNECTION);
  });
  if (!res.ok) {
    const e = await res.json().catch(() => ({}));
    throw new Error(e.error ?? e.message ?? 'No se pudo guardar');
  }
  return res.json();
}

/** De dónde sale la conciliación: el período activo o un mes de pago. */
export type StatementsSource = string | { month: number; year: number } | null;

const sourceUrl = (source: StatementsSource) => {
  if (!source) return '/api/card-statements';
  if (typeof source === 'string')
    return `/api/card-statements?period_id=${source}`;
  return `/api/card-statements?month=${source.month}&year=${source.year}`;
};

export function useCardStatements(source: StatementsSource) {
  const { refreshData } = useBudget();
  const [data, setData] = useState<ReconciliationResponse | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const turn = useRef(0);
  const hasData = useRef(false);
  const dataUrl = sourceUrl(source);

  const reload = useCallback(async () => {
    const mine = ++turn.current;
    try {
      const res = await fetch(dataUrl, { cache: 'no-store' });
      const body = await res.json();
      // Una respuesta vieja no pisa a una más nueva.
      if (mine !== turn.current) return;
      if (!res.ok) {
        setStatus(body.code === 'missing_tables' ? 'missing_tables' : 'error');
        return;
      }
      setData(body);
      hasData.current = true;
      setStatus('ready');
    } catch {
      // Sin red, lo que ya está en pantalla sigue sirviendo.
      if (mine === turn.current && !hasData.current) setStatus('error');
    }
  }, [dataUrl]);

  useEffect(() => {
    setData(null);
    hasData.current = false;
    setStatus('loading');
    void reload();
  }, [reload]);

  /** Cambia gastos de verdad: avisa también al resto de la app. */
  const withExpenses = useCallback(
    async <T>(f: () => Promise<T>): Promise<T> => {
      try {
        return await f();
      } finally {
        await reload();
        void refreshData();
      }
    },
    [reload, refreshData]
  );

  return {
    data,
    status,
    reload,
    setUp: async () => {
      await request('/api/migrate-card-statements', 'POST');
      await reload();
    },
    updateExpense: (id: string, change: ExpenseChange) =>
      withExpenses(() => request(`/api/expenses/${id}`, 'PUT', change)),
    /**
     * Guarda uno por uno y dice cuáles quedaron. Antes mira de nuevo: otra
     * pestaña pudo registrar alguno.
     */
    createExpenses: (requests: ExpenseRequest[]) =>
      withExpenses(async () => {
        const done: CreatedExpenses = {
          ids: [],
          created: [],
          ready: [],
          error: null,
        };
        try {
          const now: ReconciliationResponse = await request(dataUrl, 'GET');
          for (const { line, expense } of requests) {
            const already = now.result.lines.some(
              (l) =>
                `${l.statementId}#${l.line.key}` === line &&
                l.expenses.length > 0
            );
            if (!already) {
              const id: string = (
                await request('/api/expenses', 'POST', expense)
              ).id;
              done.ids.push(id);
              done.created.push({ line, id });
            }
            done.ready.push(line);
          }
        } catch (e) {
          done.error = (e as Error).message;
        }
        return done;
      }),
    /** Cambia el gasto y anota el arreglo, en ese orden. */
    applyFix: (fix: AppliedFix, change: ExpenseChange | null): Promise<void> =>
      withExpenses(async () => {
        if (change && fix.expenseId) {
          await request(`/api/expenses/${fix.expenseId}`, 'PUT', change);
        }
        await request('/api/card-statements/fixes', 'POST', fix);
      }),
    /** Deja el gasto como estaba y borra la anotación, en ese orden. */
    undoFix: (fix: AppliedFix): Promise<void> =>
      withExpenses(async () => {
        if (fix.before && fix.expenseId) {
          await request(`/api/expenses/${fix.expenseId}`, 'PUT', fix.before);
        }
        await request('/api/card-statements/fixes', 'DELETE', {
          statementId: fix.statementId,
          key: fix.key,
        });
      }),
    deleteExpenses: (ids: string[]) =>
      withExpenses(async () => {
        for (const id of ids) await request(`/api/expenses/${id}`, 'DELETE');
      }),
    decide: async (
      statementId: string,
      key: string,
      decision: StoredDecision | null
    ) => {
      await request('/api/card-statements/decisions', 'POST', {
        statementId,
        key,
        decision,
      });
      await reload();
    },
    decideMany: async (
      list: {
        statementId: string;
        key: string;
        decision: StoredDecision | null;
      }[]
    ) => {
      try {
        for (const d of list)
          await request('/api/card-statements/decisions', 'POST', d);
      } finally {
        await reload();
      }
    },
    link: async (
      statementId: string,
      change: {
        creditCardId?: string | null;
        paymentCategoryId?: string | null;
      }
    ) => {
      await request(`/api/card-statements/${statementId}`, 'PATCH', change);
      await reload();
    },
    remove: async (statementId: string) => {
      await request(`/api/card-statements/${statementId}`, 'DELETE');
      await reload();
    },
  };
}

export type CardStatements = ReturnType<typeof useCardStatements>;
