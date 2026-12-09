'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useBudget } from '@/context/budget-context';
import type { CambioGasto, GastoDelBanco } from '@/lib/conciliacion/arreglos';
import type {
  DecisionGuardada,
  RespuestaConciliacion,
} from '@/types/conciliacion';

export type Estado = 'cargando' | 'listo' | 'sin_tablas' | 'error';

/** Un gasto por crear y el cobro (`extracto#llave`) que lo pide. */
export interface PedidoGasto {
  linea: string;
  gasto: GastoNuevo;
}

export interface GastosCreados {
  ids: string[];
  /** Cobros que ya quedaron con gasto. */
  listos: string[];
  error: string | null;
}

export interface GastoNuevo extends GastoDelBanco {
  category_id: string;
  period_id: string;
  description: string;
}

const SIN_CONEXION = 'Se cortó la conexión. Intenta otra vez.';

async function pedir(url: string, metodo: string, cuerpo?: unknown) {
  const res = await fetch(url, {
    method: metodo,
    headers: { 'Content-Type': 'application/json' },
    body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
  }).catch(() => {
    throw new Error(SIN_CONEXION);
  });
  if (!res.ok) {
    const e = await res.json().catch(() => ({}));
    throw new Error(e.error ?? e.message ?? 'No se pudo guardar');
  }
  return res.json();
}

export function useConciliacion(periodoId: string | null) {
  const { refreshData } = useBudget();
  const [datos, setDatos] = useState<RespuestaConciliacion | null>(null);
  const [estado, setEstado] = useState<Estado>('cargando');
  const turno = useRef(0);
  const hayDatos = useRef(false);
  const urlDatos = `/api/conciliacion${periodoId ? `?period_id=${periodoId}` : ''}`;

  const recargar = useCallback(async () => {
    const mio = ++turno.current;
    try {
      const res = await fetch(urlDatos, { cache: 'no-store' });
      const cuerpo = await res.json();
      // Una respuesta vieja no pisa a una más nueva.
      if (mio !== turno.current) return;
      if (!res.ok) {
        setEstado(cuerpo.codigo === 'sin_tablas' ? 'sin_tablas' : 'error');
        return;
      }
      setDatos(cuerpo);
      hayDatos.current = true;
      setEstado('listo');
    } catch {
      // Sin red, lo que ya está en pantalla sigue sirviendo.
      if (mio === turno.current && !hayDatos.current) setEstado('error');
    }
  }, [urlDatos]);

  useEffect(() => {
    setDatos(null);
    hayDatos.current = false;
    setEstado('cargando');
    void recargar();
  }, [recargar]);

  /** Cambia gastos de verdad: avisa también al resto de la app. */
  const conGastos = useCallback(
    async <T>(f: () => Promise<T>): Promise<T> => {
      try {
        return await f();
      } finally {
        await recargar();
        void refreshData();
      }
    },
    [recargar, refreshData]
  );

  return {
    datos,
    estado,
    recargar,
    preparar: async () => {
      await pedir('/api/migrate-conciliacion', 'POST');
      await recargar();
    },
    cambiarGasto: (id: string, cambio: CambioGasto) =>
      conGastos(() => pedir(`/api/expenses/${id}`, 'PUT', cambio)),
    /**
     * Guarda uno por uno y dice cuáles quedaron. Antes mira de nuevo: otra
     * pestaña pudo registrar alguno.
     */
    crearGastos: (pedidos: PedidoGasto[]) =>
      conGastos(async () => {
        const hecho: GastosCreados = { ids: [], listos: [], error: null };
        try {
          const ahora: RespuestaConciliacion = await pedir(urlDatos, 'GET');
          for (const { linea, gasto } of pedidos) {
            const ya = ahora.resultado.lineas.some(
              (l) =>
                `${l.extractoId}#${l.linea.key}` === linea &&
                l.gastos.length > 0
            );
            if (!ya) {
              hecho.ids.push((await pedir('/api/expenses', 'POST', gasto)).id);
            }
            hecho.listos.push(linea);
          }
        } catch (e) {
          hecho.error = (e as Error).message;
        }
        return hecho;
      }),
    borrarGastos: (ids: string[]) =>
      conGastos(async () => {
        for (const id of ids) await pedir(`/api/expenses/${id}`, 'DELETE');
      }),
    decidir: async (
      extractoId: string,
      key: string,
      decision: DecisionGuardada | null
    ) => {
      await pedir('/api/conciliacion/decisiones', 'POST', {
        extractoId,
        key,
        decision,
      });
      await recargar();
    },
    decidirVarios: async (
      lista: {
        extractoId: string;
        key: string;
        decision: DecisionGuardada | null;
      }[]
    ) => {
      try {
        for (const d of lista)
          await pedir('/api/conciliacion/decisiones', 'POST', d);
      } finally {
        await recargar();
      }
    },
    asociar: async (
      extractoId: string,
      cambio: { creditCardId?: string | null; categoriaPagoId?: string | null }
    ) => {
      await pedir(`/api/conciliacion/extractos/${extractoId}`, 'PATCH', cambio);
      await recargar();
    },
    quitar: async (extractoId: string) => {
      await pedir(`/api/conciliacion/extractos/${extractoId}`, 'DELETE');
      await recargar();
    },
  };
}

export type Conciliacion = ReturnType<typeof useConciliacion>;
