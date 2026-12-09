'use client';

import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { ToastAction } from '@/components/ui/toast';
import { useToast } from '@/hooks/use-toast';
import { useBudget } from '@/context/budget-context';
import {
  arregloCorregir,
  arregloMover,
  type CambioGasto,
} from '@/lib/conciliacion/arreglos';
import { llavePareja } from '@/lib/conciliacion/conciliar';
import { fechaCorta, formatoPesos } from '@/lib/conciliacion/formato';
import { nombreExtracto } from '@/lib/conciliacion/vinculos';
import type { GastoSobrante, LineaConciliada } from '@/types/conciliacion';
import { CUBETAS, cubetaDe, type Cubeta } from './cubetas';
import { EXTRAS } from './extras';
import { Hallazgos, type AccionesHallazgos } from './hallazgos';
import { ProximasCuotas } from './proximas-cuotas';
import { textoReclamo } from './reclamo';
import { Registrar } from './registrar';
import { Resumen } from './resumen';
import {
  ListaSubidas,
  useSubidas,
  ZonaExtractos,
  ZonaSoltar,
} from './subir-extractos';
import { Tarjetas } from './tarjetas';
import { useConciliacion } from './use-conciliacion';

export function ConciliacionView() {
  const { activePeriod, periods, categories, openPeriod } = useBudget();
  const { toast } = useToast();
  const c = useConciliacion(activePeriod?.id ?? null);
  const subidas = useSubidas(() => void c.recargar());

  const [cubeta, setCubeta] = useState<Cubeta | null>(null);
  const [tarjeta, setTarjeta] = useState<string | null>(null);
  const [ocupadas, setOcupadas] = useState<Set<string>>(new Set());
  const pila = useRef<{ t: number; f: () => Promise<unknown> }[]>([]);
  const cola = useRef<Promise<void>>(Promise.resolve());
  const [registrando, setRegistrando] = useState<LineaConciliada[] | null>(
    null
  );
  const [borrando, setBorrando] = useState<GastoSobrante | null>(null);

  const avisarError = (e: unknown) =>
    toast({
      title: 'No se guardó',
      description: (e as Error).message,
      variant: 'destructive',
    });
  /** Los arreglos se guardan en fila: tocar varios seguidos no pierde ninguno. */
  const intentar = (id: string | string[], f: () => Promise<unknown>) => {
    const ids = Array.isArray(id) ? id : [id];
    setOcupadas((xs) => new Set([...Array.from(xs), ...ids]));
    cola.current = cola.current
      .then(f)
      .catch(avisarError)
      .then(() =>
        setOcupadas(
          (xs) => new Set(Array.from(xs).filter((x) => !ids.includes(x)))
        )
      );
  };
  /** Varios arreglos seguidos comparten un solo Deshacer. */
  const deshacer = (f: () => Promise<unknown>) => {
    const t = Date.now();
    pila.current = [...pila.current.filter((x) => t - x.t < 10_000), { t, f }];
    const todos = pila.current;
    return (
      <ToastAction
        altText="Deshacer"
        className="h-11"
        onClick={() => {
          pila.current = [];
          intentar('deshacer', async () => {
            for (const x of [...todos].reverse()) await x.f();
          });
        }}
      >
        {todos.length > 1 ? `Deshacer los ${todos.length}` : 'Deshacer'}
      </ToastAction>
    );
  };

  const cambiar = (
    l: LineaConciliada,
    nuevo: CambioGasto,
    antes: CambioGasto,
    titulo: string
  ) => {
    const [g] = l.gastos;
    if (!g) return;
    intentar(`${l.extractoId}#${l.linea.key}`, async () => {
      // La fecha va explícita para que el servidor no la reinterprete.
      await c.cambiarGasto(g.id, { ...nuevo, date: g.fecha });
      toast({
        title: titulo,
        description: `"${g.descripcion}"`,
        action: deshacer(() =>
          c.cambiarGasto(g.id, { ...antes, date: g.fecha })
        ),
      });
    });
  };

  const acciones: AccionesHallazgos = {
    ocupadas,
    mover: (l) => {
      const e = c.datos?.extractos.find((x) => x.id === l.extractoId);
      const [g] = l.gastos;
      if (!e || !g) return;
      cambiar(
        l,
        arregloMover(l, e),
        {
          credit_card_id: g.creditCardId,
          payment_method: g.metodo as CambioGasto['payment_method'],
        },
        `Movido a ${nombreExtracto(e)}`
      );
    },
    corregir: (l) => {
      const [g] = l.gastos;
      if (!g) return;
      const arreglo = arregloCorregir(l);
      cambiar(
        l,
        arreglo,
        { amount: g.monto },
        `Corregido a ${formatoPesos(arreglo.amount!)}`
      );
    },
    registrar: setRegistrando,
    decidir: (extractoId, key, d) =>
      intentar(
        key.startsWith('gasto|') ? key : `${extractoId}#${key}`,
        async () => {
          await c.decidir(extractoId, key, d);
          if (d) {
            toast({
              title:
                d === 'reclamar'
                  ? 'Guardado para reclamar'
                  : 'Marcado como correcto',
              action: deshacer(() => c.decidir(extractoId, key, null)),
            });
          }
        }
      ),
    confirmar: (ls) =>
      intentar(
        ls.map((l) => `${l.extractoId}#${l.linea.key}`),
        async () => {
          const pares = ls.flatMap((l) => {
            const g = l.candidato ?? l.gastos[0];
            const e = c.datos?.extractos.find((x) => x.id === l.extractoId);
            return g && e ? [{ l, g, e }] : [];
          });
          const marcar = (decision: 'es_este' | null) =>
            c.decidirVarios(
              pares.map(({ l, g }) => ({
                extractoId: l.extractoId,
                key: llavePareja(l.linea.key, g.id),
                decision,
              }))
            );
          await marcar('es_este');
          // El que está en otra parte pasa además a la tarjeta que lo cobra.
          const movidos = pares.filter(
            ({ g, e }) =>
              !(
                g.metodo === 'credit' &&
                g.creditCardId !== null &&
                e.tarjetaIds.includes(g.creditCardId)
              )
          );
          for (const { l, g, e } of movidos) {
            const arreglo = arregloMover(
              { ...l, veredicto: 'tarjeta_equivocada', gastos: [g] },
              e
            );
            await c.cambiarGasto(g.id, { ...arreglo, date: g.fecha });
          }
          toast({
            title:
              pares.length > 1
                ? `${pares.length} confirmados`
                : movidos.length
                  ? `Movido a ${nombreExtracto(pares[0].e)}`
                  : 'Confirmado',
            action: deshacer(async () => {
              for (const { g } of movidos)
                await c.cambiarGasto(g.id, {
                  credit_card_id: g.creditCardId,
                  payment_method: g.metodo as CambioGasto['payment_method'],
                  date: g.fecha,
                });
              await marcar(null);
            }),
          });
        }
      ),
    rechazar: (l) => {
      const g = l.candidato ?? l.gastos[0];
      if (!g) return;
      const key = llavePareja(l.linea.key, g.id);
      intentar(`${l.extractoId}#${l.linea.key}`, async () => {
        await c.decidir(l.extractoId, key, 'no_es_este');
        toast({
          title: 'Anotado: no es ese gasto',
          action: deshacer(() => c.decidir(l.extractoId, key, null)),
        });
      });
    },
    aceptarVarios: (ls) =>
      intentar(
        ls.map((l) => `${l.extractoId}#${l.linea.key}`),
        async () => {
          const poner = (decision: 'correcto' | null) =>
            c.decidirVarios(
              ls.map((l) => ({
                extractoId: l.extractoId,
                key: l.linea.key,
                decision,
              }))
            );
          await poner('correcto');
          toast({
            title: `${ls.length} marcados como correctos`,
            action: deshacer(() => poner(null)),
          });
        }
      ),
    borrar: setBorrando,
    reclamar: (ls, e) => {
      navigator.clipboard
        .writeText(textoReclamo(ls, e))
        .then(() =>
          toast({
            title: 'Mensaje copiado',
            description: `Pégalo en el chat de ${nombreExtracto(e)}.`,
          })
        )
        .catch(() =>
          avisarError(new Error('El navegador no dejó copiar el mensaje'))
        );
    },
  };

  const irAMes = (mes: number, anio: number) => {
    const p = periods.find(
      (x) => Number(x.month) === mes && Number(x.year) === anio
    );
    return p ? (
      <Button
        key={`${anio}-${mes}`}
        variant="outline"
        className="h-11 hover:bg-foreground/5 hover:text-foreground"
        onClick={() => void openPeriod(p.id).catch(avisarError)}
      >
        Se paga en {p.name}. Ver
      </Button>
    ) : (
      <span
        key={`${anio}-${mes}`}
        className="text-sm text-amber-700 dark:text-amber-400"
      >
        Se paga en{' '}
        {fechaCorta(
          `${anio}-${String(mes + 1).padStart(2, '0')}-01`,
          true
        ).slice(2)}
        . Crea ese período para verlo.
      </span>
    );
  };

  const hay = (c.datos?.extractos.length ?? 0) > 0;
  const tarjetaViva = c.datos?.extractos.some((e) => e.id === tarjeta)
    ? tarjeta
    : null;
  const solo = tarjetaViva
    ? nombreExtracto(c.datos!.extractos.find((e) => e.id === tarjetaViva)!)
    : cubeta
      ? CUBETAS[cubeta].nombre
      : null;
  // Al aclarar lo último de una parte, se vuelve a ver todo.
  useEffect(() => {
    if (
      cubeta &&
      c.datos &&
      !c.datos.resultado.lineas.some((l) => cubetaDe(l) === cubeta)
    )
      setCubeta(null);
  }, [c.datos, cubeta]);

  return (
    <ZonaSoltar
      subidas={subidas}
      className="mx-auto min-h-[80vh] w-[min(72rem,calc(100vw-3rem))] max-w-full space-y-8 pb-24"
    >
      <header className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">Conciliar extractos</h1>
          <p className="text-sm text-muted-foreground">
            {activePeriod
              ? `Pagos de ${activePeriod.name}`
              : 'Abre un período para empezar'}
          </p>
        </div>
        {(hay || subidas.subidas.length > 0) && (
          <ZonaExtractos subidas={subidas} compacta />
        )}
      </header>

      {c.estado === 'cargando' && (
        <p
          className="flex items-center gap-2 py-16 text-muted-foreground"
          role="status"
        >
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          Cargando tus extractos…
        </p>
      )}

      {c.estado === 'error' && (
        <div
          className="rounded-lg border border-foreground/10 px-6 py-12 text-center"
          role="alert"
        >
          <p className="font-medium">No se pudo cargar la conciliación.</p>
          <Button className="mt-4 h-11" onClick={() => void c.recargar()}>
            Intentar otra vez
          </Button>
        </div>
      )}

      {c.estado === 'sin_tablas' && (
        <div className="rounded-lg border border-foreground/10 px-6 py-12 text-center">
          <p className="text-lg font-semibold">
            Es la primera vez que usas esto
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
            Hay que crear dos tablas en tu base de datos. No cambia nada de lo
            que ya tienes.
          </p>
          <Button
            className="mt-4 h-11"
            disabled={ocupadas.has('preparar')}
            onClick={() => intentar('preparar', c.preparar)}
          >
            Crear las tablas
          </Button>
        </div>
      )}

      {c.estado === 'listo' &&
        !hay &&
        activePeriod &&
        !subidas.subidas.length && (
          <>
            <ZonaExtractos subidas={subidas} compacta={false} />
            {c.datos!.otrosMeses.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <span>Ya tienes extractos de otros meses:</span>
                {c.datos!.otrosMeses.map((m) => irAMes(m.mes, m.anio))}
              </div>
            )}
          </>
        )}

      <ListaSubidas
        subidas={subidas}
        mesActual={c.datos?.periodo ?? null}
        alCambiarMes={irAMes}
      />

      {c.estado === 'listo' && hay && c.datos && (
        <>
          <Resumen
            datos={c.datos}
            filtro={cubeta}
            alFiltrar={(x) => {
              setTarjeta(null);
              setCubeta(x);
              if (x && window.innerWidth < 640)
                requestAnimationFrame(() =>
                  document.getElementById('solo')?.scrollIntoView()
                );
            }}
            alVerPorValor={() => {
              setTarjeta(null);
              setCubeta(null);
              requestAnimationFrame(() => {
                const x = document.getElementById('por-valor');
                x?.querySelector<HTMLElement>(
                  'button[aria-expanded="false"]'
                )?.click();
                x?.scrollIntoView();
              });
            }}
          />
          {solo && (
            <div
              id="solo"
              className="flex min-h-11 scroll-mt-4 items-center justify-between gap-4 rounded-lg bg-foreground/5 py-1 pl-4 pr-1"
            >
              <p className="font-medium">Viendo solo: {solo}</p>
              <Button
                variant="ghost"
                className="h-11 hover:bg-foreground/5 hover:text-foreground"
                onClick={() => {
                  setTarjeta(null);
                  setCubeta(null);
                }}
              >
                Ver todo
              </Button>
            </div>
          )}
          <Hallazgos
            datos={c.datos}
            tarjeta={tarjetaViva}
            cubeta={cubeta}
            acciones={acciones}
          />
          <div className="space-y-3">
            <h2 id="tarjetas" className="scroll-mt-4 text-lg font-semibold">
              Qué pagar en cada tarjeta
            </h2>
            <Tarjetas
              datos={c.datos}
              categorias={categories}
              filtro={tarjetaViva}
              alFiltrar={(id) => {
                setTarjeta(id);
                setCubeta(null);
                requestAnimationFrame(() =>
                  document
                    .getElementById('solo')
                    ?.scrollIntoView({ block: 'start' })
                );
              }}
              alAsociar={(id, cambio) =>
                intentar(id, async () => {
                  const e = c.datos?.extractos.find((x) => x.id === id);
                  await c.asociar(id, cambio);
                  if (!e) return;
                  const antes =
                    'creditCardId' in cambio
                      ? { creditCardId: e.creditCardId }
                      : { categoriaPagoId: e.categoriaPagoId };
                  toast({
                    title: 'Cambio guardado',
                    description: 'Volví a revisar todos los cobros.',
                    action: deshacer(() => c.asociar(id, antes)),
                  });
                })
              }
              alQuitar={(id) => intentar(id, () => c.quitar(id))}
            />
            {EXTRAS.proximasCuotas && (
              <ProximasCuotas lineas={c.datos.resultado.lineas} />
            )}
          </div>
        </>
      )}

      {registrando && c.datos && (
        <Registrar
          lineas={registrando}
          datos={c.datos}
          categorias={categories}
          periodos={periods}
          alCerrar={() => setRegistrando(null)}
          alRegistrar={async (pedidos) => {
            const hecho = await c.crearGastos(pedidos);
            const { ids, listos } = hecho;
            const yaEstaban = listos.length - ids.length;
            if (listos.length) {
              toast({
                title:
                  ids.length === 0
                    ? 'Ya estaban registrados'
                    : ids.length === 1
                      ? 'Gasto registrado'
                      : `${ids.length} gastos registrados`,
                description:
                  ids.length && yaEstaban
                    ? `${yaEstaban} ya estaban, no los repetí.`
                    : undefined,
                action: ids.length
                  ? deshacer(() => c.borrarGastos(ids))
                  : undefined,
              });
            }
            return hecho;
          }}
        />
      )}

      <AlertDialog
        open={borrando !== null}
        onOpenChange={(abierto) => !abierto && setBorrando(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Borrar el gasto repetido?</AlertDialogTitle>
            <AlertDialogDescription>
              {borrando &&
                `"${borrando.gasto.descripcion}" del ${fechaCorta(borrando.gasto.fecha, true)} por ${formatoPesos(borrando.gasto.monto)}. Queda "${borrando.gemelo?.descripcion}" del ${fechaCorta(borrando.gemelo?.fecha ?? borrando.gasto.fecha, true)}. Esto no se puede deshacer.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11">Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="h-11"
              onClick={() => {
                const s = borrando;
                if (!s) return;
                intentar(s.key, async () => {
                  await c.borrarGastos([s.gasto.id]);
                  toast({ title: 'Gasto borrado' });
                });
              }}
            >
              Borrar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ZonaSoltar>
  );
}
