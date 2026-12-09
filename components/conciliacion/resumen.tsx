'use client';

import { pendiente, pendienteSobrante } from '@/lib/conciliacion/conciliar';
import { formatoPesos } from '@/lib/conciliacion/formato';
import { nombreExtracto } from '@/lib/conciliacion/vinculos';
import { plazo } from './plazo';
import { useConteo } from './use-conteo';
import { cn } from '@/lib/utils';
import type { RespuestaConciliacion } from '@/types/conciliacion';
import {
  CUBETAS,
  ORDEN_CUBETAS,
  montosDe,
  totalAPagar,
  totalPorAclarar,
  type Cubeta,
} from './cubetas';

const TRANQUILAS: Cubeta[] = ['cuadra', 'aceptado', 'banco', 'viejo'];

export function Resumen({
  datos,
  filtro,
  alFiltrar,
  alVerPorValor,
}: {
  datos: RespuestaConciliacion;
  filtro: Cubeta | null;
  alFiltrar: (c: Cubeta | null) => void;
  alVerPorValor: () => void;
}) {
  const { extractos, resultado } = datos;
  const total = extractos.reduce((s, e) => s + Math.round(e.pagoMinimo), 0);
  const visible = useConteo(total);

  const lineas = resultado.lineas.filter(pendiente);
  const cuantos =
    lineas.length + resultado.sobrantes.filter(pendienteSobrante).length;
  const reclamos = resultado.lineas.filter((l) => l.decision === 'reclamar');
  const porAclarar = totalPorAclarar(lineas);

  const montos = montosDe(resultado.lineas);
  const porValor = resultado.lineas.filter(
    (l) => l.veredicto === 'cuadra' && l.soloPorValor && !l.decision
  ).length;
  const sumaLineas = Array.from(montos.values()).reduce((a, b) => a + b, 0);
  const partes = ORDEN_CUBETAS.filter((c) => (montos.get(c) ?? 0) > 0);
  // Pagada o no, la app lo sabe por la categoría: lo ya cubierto no es urgente.
  const porPlazo = new Map<string, { nombres: string[]; total: number }>();
  for (const e of extractos) {
    const p = plazo(e.vence);
    const pagado = e.categoriaPagoId
      ? (datos.presupuestos[e.categoriaPagoId]?.pagado ?? 0)
      : 0;
    if (!p.urgente || pagado >= e.pagoMinimo - 10) continue;
    const antes = porPlazo.get(p.texto) ?? { nombres: [], total: 0 };
    porPlazo.set(p.texto, {
      nombres: [...antes.nombres, nombreExtracto(e)],
      total: antes.total + e.pagoMinimo,
    });
  }
  const urgentes = Array.from(porPlazo);
  const malLeidos = extractos.flatMap((e) => {
    const mal = e.controles.find((x) => !x.cuadra);
    return mal
      ? [
          `${nombreExtracto(e)}: hay ${formatoPesos(Math.abs(mal.calculado - mal.impreso))} de diferencia con lo que imprime el banco.`,
        ]
      : [];
  });
  const viejos = resultado.lineas.filter(
    (l) => l.veredicto === 'sin_historial' && !l.decision
  );
  // Sin ningún cobro que cuadre no hay con qué decir que todo está bien.
  const hayCuadre = resultado.lineas.some((l) => l.veredicto === 'cuadra');
  const sinTarjeta = extractos.filter((e) => !e.creditCardId).length;

  return (
    <section aria-label="Resumen" className="space-y-4 sm:space-y-6">
      <div>
        <h2 className="max-w-4xl text-balance text-2xl font-semibold leading-tight sm:text-3xl">
          Te cobran{' '}
          <span className="tabular-nums">{formatoPesos(visible)}</span> en{' '}
          {extractos.length === 1
            ? '1 tarjeta'
            : `${extractos.length} tarjetas`}
          .{' '}
          {cuantos > 0 ? (
            <span className="text-orange-700 dark:text-primary lg:block">
              {cuantos === 1 ? 'Falta 1 cosa' : `Faltan ${cuantos} cosas`} por
              aclarar
              {porAclarar > 0 && (
                <>
                  , por{' '}
                  <span className="tabular-nums">
                    {formatoPesos(porAclarar)}
                  </span>
                </>
              )}
              .
            </span>
          ) : reclamos.length > 0 ? (
            <span className="text-red-700 dark:text-red-400 lg:block">
              Vas a reclamar {formatoPesos(totalAPagar(reclamos))}.
            </span>
          ) : sinTarjeta === 0 && !malLeidos.length && hayCuadre ? (
            <span className="text-emerald-700 dark:text-emerald-400">
              No queda nada por aclarar.
            </span>
          ) : null}
        </h2>
        {urgentes.length > 0 && (
          <a
            href="#tarjetas"
            className="mt-2 flex min-h-11 flex-wrap content-center items-center gap-x-4 rounded-md text-sm text-muted-foreground underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground"
          >
            {urgentes.map(([texto, { nombres, total: debe }]) => (
              <span key={texto}>
                <span className="font-medium text-red-700 dark:text-red-400">
                  {texto}:{' '}
                  <span className="tabular-nums">{formatoPesos(debe)}</span>
                </span>{' '}
                ({nombres.join(' y ')})
              </span>
            ))}
          </a>
        )}
        {malLeidos.map((t) => (
          <p
            key={t}
            role="alert"
            className="mt-2 font-medium text-red-700 dark:text-red-400"
          >
            No leí bien {t}
          </p>
        ))}
        {porValor > 0 && (
          <button
            type="button"
            onClick={alVerPorValor}
            className="flex min-h-11 items-center rounded-md text-left text-sm text-muted-foreground underline decoration-foreground/30 underline-offset-4 hover:decoration-foreground"
          >
            {porValor === 1
              ? '1 cuadra por el valor, con otro nombre. Míralo.'
              : `${porValor} cuadran por el valor, con otro nombre. Míralos.`}
          </button>
        )}
        {viejos.length > 0 && (
          <p
            className={cn(
              'mt-2 text-sm text-muted-foreground',
              hayCuadre && 'hidden sm:block'
            )}
          >
            {viejos.length === 1
              ? 'No puedo revisar 1 cobro'
              : `No puedo revisar ${viejos.length} cobros`}{' '}
            por {formatoPesos(totalAPagar(viejos))}: son de antes de tus gastos
            con tarjeta en la app.
          </p>
        )}
        {sinTarjeta > 0 && (
          <p className="mt-2 text-sm text-amber-700 dark:text-amber-400">
            {sinTarjeta === 1
              ? 'Un extracto no tiene tarjeta en la app. Elígela abajo para revisarlo.'
              : `${sinTarjeta} extractos no tienen tarjeta en la app. Elígelas abajo para revisarlos.`}
          </p>
        )}
      </div>

      {sumaLineas > 0 && (
        <div>
          <div
            className="flex h-4 w-full gap-px overflow-hidden rounded-sm bg-foreground/5"
            aria-hidden
          >
            {partes.map((c) => (
              <div
                key={c}
                className={cn(
                  'h-full min-w-1 origin-left transition-[flex-grow,opacity] duration-300 ease-out animate-in slide-in-from-left-full motion-reduce:animate-none motion-reduce:transition-none',
                  CUBETAS[c].barra,
                  filtro && filtro !== c && 'opacity-25'
                )}
                style={{ flexGrow: montos.get(c), flexBasis: 0 }}
              />
            ))}
          </div>
          <ul className="-mx-2 mt-3 grid grid-cols-2 gap-x-1 sm:grid-cols-[repeat(auto-fit,minmax(9rem,1fr))] sm:gap-y-1">
            {partes.map((c) => (
              <li
                key={c}
                // En el teléfono, primero lo que pide algo.
                className={cn(TRANQUILAS.includes(c) && 'hidden sm:block')}
              >
                <button
                  type="button"
                  aria-pressed={filtro === c}
                  onClick={() => alFiltrar(filtro === c ? null : c)}
                  className={cn(
                    'grid min-h-11 w-full grid-cols-[auto_1fr] items-center gap-x-2 rounded-md px-2 py-1 text-left text-sm transition-colors hover:bg-foreground/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                    filtro === c && 'bg-foreground/10'
                  )}
                >
                  <span
                    className={cn(
                      'h-2.5 w-2.5 rounded-[2px]',
                      CUBETAS[c].barra
                    )}
                    aria-hidden
                  />
                  <span className="text-muted-foreground">
                    {CUBETAS[c].nombre}
                  </span>
                  <span className="col-start-2 font-medium tabular-nums">
                    {formatoPesos(montos.get(c) ?? 0)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
