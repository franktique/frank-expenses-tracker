'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  FileText,
  Loader2,
  Lock,
  Plus,
  TriangleAlert,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatoPesos } from '@/lib/conciliacion/formato';
import { cn } from '@/lib/utils';
import { BANCO_LABELS, type Banco } from '@/types/conciliacion';

interface Leido {
  banco: Banco;
  ultimos4: string;
  pagoMinimo: number;
  lineas: number;
  cuadra: boolean;
  reemplazo: boolean;
  mes: number;
  anio: number;
}

type Fase =
  | { tipo: 'espera' }
  | { tipo: 'leyendo' }
  | { tipo: 'listo'; leido: Leido }
  | { tipo: 'clave'; mala: boolean }
  | { tipo: 'error'; texto: string };

interface Subida {
  id: number;
  archivo: File;
  fase: Fase;
}

let siguiente = 1;

export function useSubidas(alTerminar: () => void) {
  const [subidas, setSubidas] = useState<Subida[]>([]);
  const ocupado = useRef(false);
  const terminar = useRef(alTerminar);
  terminar.current = alTerminar;

  const poner = useCallback((id: number, fase: Fase) => {
    setSubidas((xs) => xs.map((x) => (x.id === id ? { ...x, fase } : x)));
  }, []);

  const enviar = useCallback(
    async (s: Subida, clave?: string): Promise<boolean> => {
      poner(s.id, { tipo: 'leyendo' });
      const form = new FormData();
      form.append('archivo', s.archivo);
      if (clave) form.append('clave', clave);
      try {
        const res = await fetch('/api/conciliacion/extractos', {
          method: 'POST',
          body: form,
        });
        const cuerpo = await res.json().catch(() => ({}));
        if (res.ok) {
          poner(s.id, { tipo: 'listo', leido: cuerpo });
          return true;
        }
        if (cuerpo.codigo === 'pide_clave' || cuerpo.codigo === 'clave_mala') {
          poner(s.id, { tipo: 'clave', mala: cuerpo.codigo === 'clave_mala' });
          return false;
        }
        poner(s.id, {
          tipo: 'error',
          texto: cuerpo.error ?? 'No se pudo subir este archivo.',
        });
      } catch {
        poner(s.id, { tipo: 'error', texto: 'Se cortó la conexión.' });
      }
      return false;
    },
    [poner]
  );

  // Uno a la vez: el orden de llegada es el orden en que se lee.
  useEffect(() => {
    const proxima = subidas.find((s) => s.fase.tipo === 'espera');
    if (!proxima || ocupado.current) return;
    ocupado.current = true;
    const ultima = subidas.filter((s) => s.fase.tipo === 'espera').length === 1;
    void enviar(proxima).then(() => {
      ocupado.current = false;
      if (ultima) terminar.current();
      else setSubidas((xs) => [...xs]);
    });
  }, [subidas, enviar]);

  return {
    subidas,
    agregar: (archivos: File[]) =>
      setSubidas((xs) => [
        ...xs.filter((x) => x.fase.tipo !== 'listo' && x.fase.tipo !== 'error'),
        ...archivos.map((archivo) => ({
          id: siguiente++,
          archivo,
          fase: { tipo: 'espera' } as Fase,
        })),
      ]),
    conClave: async (s: Subida, clave: string) => {
      if (await enviar(s, clave)) terminar.current();
    },
    cerrar: () => setSubidas([]),
  };
}

export type Subidas = ReturnType<typeof useSubidas>;

/** Los PDF se pueden soltar en cualquier parte de la página. */
export function ZonaSoltar({
  subidas,
  children,
  className,
}: {
  subidas: Subidas;
  children: React.ReactNode;
  className?: string;
}) {
  const [encima, setEncima] = useState(false);
  const trae = (e: React.DragEvent) => e.dataTransfer.types.includes('Files');
  return (
    <div
      className={cn('relative', className)}
      onDragOver={(e) => {
        if (!trae(e)) return;
        e.preventDefault();
        setEncima(true);
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node))
          setEncima(false);
      }}
      onDrop={(e) => {
        if (!trae(e)) return;
        e.preventDefault();
        setEncima(false);
        subidas.agregar(Array.from(e.dataTransfer.files));
      }}
    >
      {children}
      {encima && (
        <div className="pointer-events-none absolute inset-0 z-20 !mt-0 rounded-lg border-2 border-dashed border-primary bg-background/95 duration-150 animate-in fade-in motion-reduce:animate-none">
          <p className="sticky top-1/3 py-16 text-center text-2xl font-semibold">
            Suelta los extractos aquí
          </p>
        </div>
      )}
    </div>
  );
}

export function ZonaExtractos({
  subidas,
  compacta,
}: {
  subidas: Subidas;
  compacta: boolean;
}) {
  const entrada = useRef<HTMLInputElement>(null);

  const elegir = (
    <input
      ref={entrada}
      type="file"
      accept="application/pdf,.pdf"
      multiple
      className="sr-only"
      tabIndex={-1}
      aria-label="Elegir extractos en PDF"
      data-testid="archivos-extractos"
      onChange={(e) => {
        subidas.agregar(Array.from(e.target.files ?? []));
        e.target.value = '';
      }}
    />
  );
  if (compacta) {
    return (
      <div>
        {elegir}
        <Button
          variant="outline"
          className="h-11 gap-2"
          onClick={() => entrada.current?.click()}
        >
          <Plus aria-hidden />
          <span>
            Subir<span className="sr-only sm:not-sr-only"> extractos</span>
          </span>
        </Button>
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-dashed border-foreground/25 px-6 py-14 text-center">
      {elegir}
      <FileText
        className="mx-auto h-10 w-10 text-muted-foreground"
        strokeWidth={1.25}
        aria-hidden
      />
      <p className="mt-4 text-xl font-semibold">
        Suelta aquí los extractos de tus tarjetas
      </p>
      <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
        Puedes soltar varios a la vez. Leo los PDF de Nu, Banco Falabella y
        Davivienda. El archivo no se guarda, solo sus movimientos.
      </p>
      <Button className="mt-6 h-11" onClick={() => entrada.current?.click()}>
        Elegir archivos
      </Button>
    </div>
  );
}

export function ListaSubidas({
  subidas,
  mesActual,
  alCambiarMes,
}: {
  subidas: Subidas;
  mesActual: { mes: number; anio: number } | null;
  alCambiarMes: (mes: number, anio: number) => React.ReactNode;
}) {
  const [verTodos, setVerTodos] = useState(false);
  const leidos = subidas.subidas.flatMap((s) =>
    s.fase.tipo === 'listo' ? [s.fase.leido] : []
  );
  const total = Array.from(
    new Map(
      leidos.map((l) => [
        `${l.banco} ${l.ultimos4} ${l.mes} ${l.anio}`,
        Math.round(l.pagoMinimo),
      ])
    ).values()
  ).reduce((a, b) => a + b, 0);
  const limpias =
    leidos.length === subidas.subidas.length &&
    leidos.every(
      (l) =>
        l.cuadra &&
        (!mesActual || (l.mes === mesActual.mes && l.anio === mesActual.anio))
    );
  // Si todo salió bien, la lista se recoge y deja ver la respuesta.
  const { cerrar } = subidas;
  const [recogida, setRecogida] = useState(false);
  const caja = useRef<HTMLElement>(null);
  const encima = useRef(false);
  const ultima = subidas.subidas[subidas.subidas.length - 1]?.id;
  useEffect(() => {
    if (ultima !== undefined)
      caja.current?.scrollIntoView({ block: 'nearest' });
  }, [ultima]);
  useEffect(() => {
    setRecogida(false);
    setVerTodos(false);
    if (!limpias || !leidos.length) return;
    // Nada se mueve si ya empezó a tocar la página.
    const quieta = () => clearTimeout(t);
    const t = setTimeout(() => {
      if (!encima.current) setRecogida(true);
    }, 2500);
    window.addEventListener('pointerdown', quieta);
    window.addEventListener('wheel', quieta, { passive: true });
    return () => {
      clearTimeout(t);
      window.removeEventListener('pointerdown', quieta);
      window.removeEventListener('wheel', quieta);
    };
  }, [limpias, leidos.length]);

  if (!subidas.subidas.length) return null;
  const activas = subidas.subidas.some(
    (s) => s.fase.tipo === 'espera' || s.fase.tipo === 'leyendo'
  );
  const fallidos = subidas.subidas.filter(
    (s) => s.fase.tipo === 'error'
  ).length;
  return (
    <section
      ref={caja}
      onPointerEnter={() => (encima.current = true)}
      onPointerLeave={() => (encima.current = false)}
      aria-label="Extractos subidos"
      aria-live="polite"
      className="scroll-mt-4 rounded-lg border border-foreground/10"
    >
      <div
        className={cn(
          'grid transition-[grid-template-rows,visibility] duration-300 ease-out motion-reduce:transition-none',
          recogida && !verTodos
            ? 'invisible grid-rows-[0fr]'
            : 'grid-rows-[1fr]'
        )}
      >
        <ul className="min-h-0 divide-y divide-foreground/10 overflow-hidden">
          {subidas.subidas.map((s) => (
            <li
              key={s.id}
              className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 text-sm"
            >
              <IconoFase fase={s.fase} />
              <FilaSubida s={s} subidas={subidas} />
              {s.fase.tipo === 'listo' &&
                mesActual &&
                (s.fase.leido.mes !== mesActual.mes ||
                  s.fase.leido.anio !== mesActual.anio) &&
                alCambiarMes(s.fase.leido.mes, s.fase.leido.anio)}
            </li>
          ))}
        </ul>
      </div>
      <div
        className={cn(
          'flex min-h-14 flex-wrap items-center gap-x-3 px-4 py-1 text-sm',
          !(recogida && !verTodos) && 'border-t border-foreground/10'
        )}
      >
        {activas ? (
          <span className="text-muted-foreground">
            {leidos.length} de {subidas.subidas.length}
          </span>
        ) : (
          <>
            {recogida && (
              <Check
                className="h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                aria-hidden
              />
            )}
            <span className="font-medium">
              {leidos.length === 1
                ? '1 extracto leído'
                : `${leidos.length} extractos leídos`}
              {fallidos > 0 && (
                <span className="text-red-700 dark:text-red-400">
                  ,{' '}
                  {fallidos === 1
                    ? '1 no se pudo leer'
                    : `${fallidos} no se pudieron leer`}
                </span>
              )}
            </span>
            {recogida && (
              <Button
                variant="ghost"
                className="h-11 px-2 text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
                aria-expanded={verTodos}
                onClick={() => setVerTodos(!verTodos)}
              >
                {verTodos ? 'Ocultar' : 'Ver cada uno'}
              </Button>
            )}
            <Button
              variant="ghost"
              className="h-11 px-2 text-muted-foreground hover:bg-foreground/5 hover:text-foreground"
              onClick={cerrar}
            >
              Cerrar
            </Button>
          </>
        )}
        <span className="ml-auto text-base font-semibold tabular-nums">
          {total > 0 && formatoPesos(total)}
        </span>
      </div>
    </section>
  );
}

function IconoFase({ fase }: { fase: Fase }) {
  const base = 'h-4 w-4 shrink-0';
  switch (fase.tipo) {
    case 'leyendo':
      return (
        <Loader2
          className={cn(base, 'animate-spin text-primary')}
          aria-hidden
        />
      );
    case 'listo':
      return fase.leido.cuadra ? (
        <Check
          className={cn(
            base,
            'text-emerald-600 duration-300 animate-in zoom-in-0 motion-reduce:animate-none dark:text-emerald-400'
          )}
          aria-hidden
        />
      ) : (
        <TriangleAlert
          className={cn(base, 'text-red-600 dark:text-red-400')}
          aria-hidden
        />
      );
    case 'clave':
      return (
        <Lock
          className={cn(base, 'text-amber-600 dark:text-amber-400')}
          aria-hidden
        />
      );
    case 'error':
      return (
        <TriangleAlert
          className={cn(base, 'text-red-600 dark:text-red-400')}
          aria-hidden
        />
      );
    default:
      return (
        <FileText className={cn(base, 'text-muted-foreground')} aria-hidden />
      );
  }
}

function FilaSubida({ s, subidas }: { s: Subida; subidas: Subidas }) {
  const [clave, setClave] = useState('');
  const { fase } = s;
  if (fase.tipo === 'listo') {
    const { leido } = fase;
    return (
      <>
        <span className="font-medium">
          {BANCO_LABELS[leido.banco]}{' '}
          <span className="tabular-nums text-muted-foreground">
            {leido.ultimos4}
          </span>
        </span>
        <span className="text-muted-foreground">
          {leido.cuadra
            ? `${leido.lineas} movimientos, suma exacta`
            : 'La suma no da. Revisa este extracto a mano.'}
          {leido.reemplazo && ' (ya estaba, lo actualicé)'}
        </span>
        <span className="ml-auto font-medium tabular-nums">
          {formatoPesos(leido.pagoMinimo)}
        </span>
      </>
    );
  }
  return (
    <>
      <span className="min-w-0 max-w-[calc(100%-2rem)] truncate">
        {s.archivo.name}
      </span>
      {fase.tipo === 'espera' && (
        <span className="text-muted-foreground">En espera</span>
      )}
      {fase.tipo === 'leyendo' && (
        <span className="text-muted-foreground">Leyendo…</span>
      )}
      {fase.tipo === 'error' && (
        <span className="text-red-700 dark:text-red-400">{fase.texto}</span>
      )}
      {fase.tipo === 'clave' && (
        <form
          className="flex w-full items-center gap-2 sm:ml-auto sm:w-auto"
          onSubmit={(e) => {
            e.preventDefault();
            if (clave) void subidas.conClave(s, clave);
          }}
        >
          <Input
            type="password"
            autoComplete="off"
            value={clave}
            onChange={(e) => setClave(e.target.value)}
            placeholder="Clave del PDF"
            aria-label={`Clave de ${s.archivo.name}`}
            aria-invalid={fase.mala}
            className="h-11 sm:w-40"
          />
          <Button type="submit" variant="outline" className="h-11">
            Abrir
          </Button>
          {fase.mala && (
            <span className="text-red-700 dark:text-red-400">
              Esa clave no abre el PDF
            </span>
          )}
        </form>
      )}
    </>
  );
}
