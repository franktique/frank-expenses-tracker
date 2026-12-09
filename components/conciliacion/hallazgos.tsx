'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronRight, Copy } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import {
  diasEntre,
  fechaCorta,
  formatoPesos,
} from '@/lib/conciliacion/formato';
import { nombreExtracto } from '@/lib/conciliacion/vinculos';
import { cn } from '@/lib/utils';
import type {
  DecisionGuardada,
  ExtractoGuardado,
  GastoSobrante,
  LineaConciliada,
  RespuestaConciliacion,
} from '@/types/conciliacion';
import {
  CUBETAS,
  agrupar,
  totalAPagar,
  totalPorAclarar,
  type Cubeta,
} from './cubetas';
import { EXTRAS } from './extras';
import { AccionesFila, Fila } from './fila';
import { botonReclamo, esDobleCobro } from './reclamo';

export interface AccionesHallazgos {
  ocupadas: Set<string>;
  mover: (l: LineaConciliada) => void;
  corregir: (l: LineaConciliada) => void;
  registrar: (ls: LineaConciliada[]) => void;
  decidir: (
    extractoId: string,
    key: string,
    d: DecisionGuardada | null
  ) => void;
  /** El gasto propuesto sí (o no) es de ese cobro. */
  confirmar: (ls: LineaConciliada[]) => void;
  rechazar: (l: LineaConciliada) => void;
  aceptarVarios: (ls: LineaConciliada[]) => void;
  borrar: (s: GastoSobrante) => void;
  reclamar: (ls: LineaConciliada[], e: ExtractoGuardado) => void;
}

interface Props {
  datos: RespuestaConciliacion;
  tarjeta: string | null;
  cubeta: Cubeta | null;
  acciones: AccionesHallazgos;
}

const CUBETA_DE_GRUPO = {
  sospechosos: 'alerta',
  saldoMora: 'alerta',
  mora: 'alerta',
  reclamos: 'reclamo',
  otraTarjeta: 'tarjeta',
  porConfirmar: 'falta',
  noRegistrados: 'falta',
  otroValor: 'valor',
  cuadran: 'cuadra',
  porValor: 'cuadra',
  aceptados: 'aceptado',
  banco: 'banco',
  viejos: 'viejo',
} as const satisfies Record<string, Cubeta>;

export function Hallazgos({ datos, tarjeta, cubeta, acciones: a }: Props) {
  const g = agrupar({
    lineas: datos.resultado.lineas.filter(
      (l) => !tarjeta || l.extractoId === tarjeta
    ),
    sobrantes: datos.resultado.sobrantes.filter(
      (s) => !tarjeta || s.extractoId === tarjeta
    ),
  });
  const ver = (grupo: keyof typeof CUBETA_DE_GRUPO) =>
    (!cubeta || cubeta === CUBETA_DE_GRUPO[grupo]) && g[grupo].length > 0;
  const extractoDe = (id: string) => datos.extractos.find((e) => e.id === id)!;

  const lista = useRef<HTMLDivElement>(null);
  const ultimo = useRef({ t: 0, x: 0, y: 0 });
  const enfocar = useRef<{ id: string; siguiente: string | null } | null>(null);

  // La fila de abajo sube bajo el dedo: un doble toque no arregla dos.
  const tocar = (ev: React.MouseEvent<HTMLElement>, f: () => void) => {
    const antes = ultimo.current;
    const ahora = { t: ev.timeStamp, x: ev.clientX, y: ev.clientY };
    ultimo.current = ahora;
    if (
      ahora.t - antes.t < 500 &&
      Math.abs(ahora.x - antes.x) < 12 &&
      Math.abs(ahora.y - antes.y) < 12
    )
      return;
    const filas = Array.from(
      lista.current?.querySelectorAll<HTMLElement>('[data-fila]') ?? []
    );
    const i = filas.findIndex((x) => x.contains(ev.currentTarget));
    const otra = filas[i + 1] ?? filas[i - 1];
    if (i >= 0)
      enfocar.current = {
        id: filas[i].dataset.fila!,
        siguiente: otra?.dataset.fila ?? null,
      };
    f();
  };

  // Con el teclado se sigue en la fila de al lado, no desde el principio.
  useEffect(() => {
    const e = enfocar.current;
    if (!e || a.ocupadas.has(e.id)) return;
    enfocar.current = null;
    if (document.activeElement !== document.body || !e.siguiente) return;
    lista.current
      ?.querySelector<HTMLElement>(
        `[data-fila="${CSS.escape(e.siguiente)}"] button`
      )
      ?.focus({ preventScroll: true });
  }, [datos, a.ocupadas]);

  const boton = (
    id: string,
    texto: string,
    f: () => void,
    principal = false,
    de?: LineaConciliada
  ) => (
    <Button
      key={texto}
      variant="outline"
      className={cn(
        'h-11 [@media(pointer:fine)]:h-9',
        principal
          ? 'border-primary/50 px-3 text-orange-700 hover:bg-primary hover:text-primary-foreground dark:text-orange-400 dark:hover:text-primary-foreground sm:px-4'
          : 'border-transparent px-2 text-muted-foreground hover:bg-foreground/5 hover:text-foreground sm:px-4'
      )}
      aria-label={
        de &&
        `${texto}: ${de.linea.descripcion}, ${formatoPesos(de.linea.valor)}`
      }
      onClick={(ev) => tocar(ev, f)}
    >
      {texto}
    </Button>
  );
  const enEspera = (id: string) =>
    a.ocupadas.has(id) ? (
      <span
        role="status"
        className="flex min-h-11 items-center px-2 text-sm text-muted-foreground [@media(pointer:fine)]:min-h-9"
      >
        Guardando…
      </span>
    ) : null;
  const fila = (l: LineaConciliada, acciones?: React.ReactNode) => (
    <Fila
      key={`${l.extractoId}#${l.linea.key}`}
      l={l}
      extracto={extractoDe(l.extractoId)}
      tarjetas={datos.tarjetas}
      acciones={enEspera(`${l.extractoId}#${l.linea.key}`) ?? acciones}
    />
  );
  const idDe = (l: LineaConciliada) => `${l.extractoId}#${l.linea.key}`;
  const correcto = (l: LineaConciliada, texto: string) =>
    boton(
      idDe(l),
      texto,
      () => a.decidir(l.extractoId, l.linea.key, 'correcto'),
      false,
      l
    );
  const reclamar = (l: LineaConciliada) =>
    boton(
      idDe(l),
      botonReclamo(l),
      () => a.decidir(l.extractoId, l.linea.key, 'reclamar'),
      false,
      l
    );
  const noEsEste = (l: LineaConciliada) =>
    boton(idDe(l), 'No es este gasto', () => a.rechazar(l), false, l);

  const esEste = (l: LineaConciliada) => {
    const c = l.candidato;
    const e = extractoDe(l.extractoId);
    const enOtra =
      c &&
      !(
        c.metodo === 'credit' &&
        c.creditCardId !== null &&
        e.tarjetaIds.includes(c.creditCardId)
      );
    return boton(
      idDe(l),
      enOtra ? `Sí, mover a ${nombreExtracto(e)}` : 'Sí, es este',
      () => a.confirmar([l]),
      !!c,
      l
    );
  };

  const sinRegistrar = g.pagos.filter((l) =>
    l.alertas.some((x) => x.tipo === 'pago_sin_registrar')
  ).length;

  const nada =
    !cubeta &&
    !g.sospechosos.length &&
    !g.otraTarjeta.length &&
    !g.porConfirmar.length &&
    !g.noRegistrados.length &&
    !g.otroValor.length &&
    !g.saldoMora.length &&
    !g.mora.length &&
    !g.sobrantes.length;

  return (
    <div ref={lista} className="space-y-8 [container-type:inline-size]">
      {nada && (
        <p className="rounded-lg border border-emerald-600/30 bg-emerald-600/5 px-4 py-6 text-center font-medium text-emerald-700 dark:text-emerald-400">
          {tarjeta
            ? 'Esta tarjeta no tiene nada por aclarar.'
            : g.reclamos.length
              ? `Revisaste todo. Reclámale al banco ${g.reclamos.length === 1 ? 'el cobro' : `los ${g.reclamos.length} cobros`} de abajo antes de pagar.`
              : 'Revisaste todo.'}
        </p>
      )}

      {ver('sospechosos') && (
        <Grupo
          cubeta="alerta"
          titulo="¿Los reconoces?"
          ayuda="Cobros que no te cuadran con nada y traen algo raro."
          lineas={g.sospechosos}
        >
          {g.sospechosos.map((l) =>
            fila(l, [
              l.candidato ? esEste(l) : null,
              l.candidato
                ? noEsEste(l)
                : !l.gastos.length
                  ? boton(
                      idDe(l),
                      esDobleCobro(l)
                        ? 'Fueron dos compras'
                        : 'Es mío, registrar',
                      () => a.registrar([l]),
                      false,
                      l
                    )
                  : correcto(l, 'Está bien'),
              reclamar(l),
            ])
          )}
        </Grupo>
      )}

      {ver('otraTarjeta') && (
        <Grupo
          cubeta="tarjeta"
          titulo="Los pusiste en otra tarjeta"
          ayuda="El banco los cobra en una y tú los registraste en otra."
          lineas={g.otraTarjeta}
        >
          {g.otraTarjeta.map((l) =>
            fila(l, [
              boton(
                idDe(l),
                `Mover a ${nombreExtracto(extractoDe(l.extractoId))}`,
                () => (l.soloPorValor ? a.confirmar([l]) : a.mover(l)),
                true,
                l
              ),
              l.soloPorValor && noEsEste(l),
              correcto(l, 'Dejar así'),
            ])
          )}
        </Grupo>
      )}

      {ver('porConfirmar') && (
        <Grupo
          cubeta="falta"
          titulo="¿Es este gasto?"
          ayuda="Tienes uno del mismo valor, con otro nombre o pagado de otra forma."
          lineas={g.porConfirmar}
          accion={
            g.porConfirmar.length > 1 ? (
              <Button
                className="h-11 [@media(pointer:fine)]:h-9"
                disabled={g.porConfirmar.some((l) => a.ocupadas.has(idDe(l)))}
                onClick={() => a.confirmar(g.porConfirmar)}
              >
                Sí a los {g.porConfirmar.length}
              </Button>
            ) : null
          }
        >
          {g.porConfirmar.map((l) =>
            fila(l, [esEste(l), noEsEste(l), reclamar(l)])
          )}
        </Grupo>
      )}

      {ver('noRegistrados') && (
        <Grupo
          cubeta="falta"
          titulo="No los tienes registrados"
          ayuda="El banco los cobra y no encontré un gasto parecido."
          lineas={g.noRegistrados}
          accion={
            EXTRAS.registrarVarios && g.noRegistrados.length > 1 ? (
              <Button
                className="h-11 [@media(pointer:fine)]:h-9"
                onClick={() => a.registrar(g.noRegistrados)}
              >
                Registrar los {g.noRegistrados.length}
              </Button>
            ) : null
          }
        >
          {g.noRegistrados.map((l) =>
            fila(l, [
              boton(idDe(l), 'Registrar', () => a.registrar([l]), true, l),
              reclamar(l),
              correcto(l, 'Ignorar'),
            ])
          )}
        </Grupo>
      )}

      {ver('otroValor') && (
        <Grupo
          cubeta="valor"
          titulo="Los registraste por otro valor"
          ayuda="Parecen el mismo gasto, con una cifra distinta."
          lineas={g.otroValor}
        >
          {g.otroValor.map((l) =>
            fila(l, [
              boton(
                idDe(l),
                `Corregir a ${formatoPesos(l.linea.valor)}`,
                () => a.corregir(l),
                true,
                l
              ),
              correcto(l, 'Dejar así'),
              reclamar(l),
            ])
          )}
        </Grupo>
      )}

      {ver('saldoMora') && (
        <Grupo
          cubeta="alerta"
          titulo="Quedó sin pagar del mes pasado"
          ayuda="El banco lo suma al pago de este mes."
          lineas={g.saldoMora}
        >
          {g.saldoMora.map((l) =>
            fila(l, [correcto(l, 'Sí, lo debo'), reclamar(l)])
          )}
        </Grupo>
      )}

      {ver('mora') && (
        <Grupo
          cubeta="alerta"
          titulo="Intereses por pagar tarde"
          ayuda="Si pagaste a tiempo, esto se le reclama al banco."
          lineas={g.mora}
          accion={
            g.mora.length > 1 ? (
              <Button
                variant="outline"
                className="h-11 hover:bg-foreground/5 hover:text-foreground [@media(pointer:fine)]:h-9"
                disabled={g.mora.some((l) => a.ocupadas.has(idDe(l)))}
                onClick={() => a.aceptarVarios(g.mora)}
              >
                Están bien los {g.mora.length}
              </Button>
            ) : null
          }
        >
          {g.mora.map((l) => fila(l, [correcto(l, 'Está bien'), reclamar(l)]))}
        </Grupo>
      )}

      {!cubeta && g.sobrantes.length > 0 && (
        <Grupo
          cubeta="viejo"
          titulo="Los registraste y el banco no los cobra"
          ayuda="No suman a lo que debes pagar."
        >
          {g.sobrantes.map((s) => {
            const e = extractoDe(s.extractoId);
            const cerca = diasEntre(s.gasto.fecha, e.corte) <= 3;
            return (
              <li
                key={s.key}
                data-fila={s.key}
                className="grid grid-cols-[3.25rem_minmax(0,1fr)_auto] items-baseline gap-x-3 px-3 py-3 sm:px-4 [@container(min-width:42rem)]:grid-cols-[3.25rem_minmax(0,1fr)_auto_7rem] [@container(min-width:42rem)]:items-center [@container(min-width:42rem)]:gap-x-4"
              >
                <span className="text-sm tabular-nums text-muted-foreground">
                  {fechaCorta(s.gasto.fecha)}
                </span>
                <p className="min-w-0 break-words font-medium">
                  {s.gasto.descripcion}
                  <span className="block text-sm font-normal text-muted-foreground [@container(min-width:56rem)]:ml-2 [@container(min-width:56rem)]:inline">
                    {nombreExtracto(e)}
                  </span>
                </p>
                <span className="whitespace-nowrap text-right font-medium tabular-nums [@container(min-width:42rem)]:col-start-4 [@container(min-width:42rem)]:row-[1/span_2] [@container(min-width:42rem)]:self-center">
                  {formatoPesos(s.gasto.monto)}
                </span>
                <p className="col-span-3 mt-1 text-sm text-muted-foreground sm:col-[2/4] [@container(min-width:42rem)]:col-[2/3] [@container(min-width:42rem)]:row-start-2">
                  {s.tipo === 'duplicado_app'
                    ? `Tienes otro igual que sí cobran: "${s.gemelo?.descripcion}", ${fechaCorta(s.gemelo?.fecha ?? '')}. Parece registrado dos veces.`
                    : cerca
                      ? 'Fue cerca del corte: puede llegar en el próximo extracto.'
                      : 'Puede estar en otra tarjeta, o nunca se cobró.'}
                </p>
                <AccionesFila>
                  {enEspera(s.key) ?? [
                    s.tipo === 'duplicado_app' &&
                      boton(
                        s.key,
                        'Borrar el repetido',
                        () => a.borrar(s),
                        true
                      ),
                    boton(s.key, 'Dejar así', () =>
                      a.decidir(s.extractoId, s.key, 'correcto')
                    ),
                  ]}
                </AccionesFila>
              </li>
            );
          })}
        </Grupo>
      )}

      {ver('reclamos') && (
        <Grupo
          cubeta="reclamo"
          titulo="Para reclamarle al banco"
          ayuda="Los marcaste como cobros que no corresponden."
          lineas={g.reclamos}
          accion={
            EXTRAS.reclamo
              ? datos.extractos
                  .filter((e) => g.reclamos.some((l) => l.extractoId === e.id))
                  .map((e) => (
                    <Button
                      key={e.id}
                      variant="outline"
                      className="h-11 hover:bg-foreground/5 hover:text-foreground [@media(pointer:fine)]:h-9"
                      onClick={() => a.reclamar(g.reclamos, e)}
                    >
                      <Copy aria-hidden />
                      Copiar mensaje para {nombreExtracto(e)}
                    </Button>
                  ))
              : null
          }
        >
          {g.reclamos.map((l) =>
            fila(
              l,
              boton(idDe(l), 'Deshacer', () =>
                a.decidir(l.extractoId, l.linea.key, null)
              )
            )
          )}
        </Grupo>
      )}

      <div className="divide-y divide-foreground/10 border-y border-foreground/10">
        {ver('cuadran') && (
          <Pliegue
            cubeta="cuadra"
            titulo={`${g.cuadran.length} ${g.cuadran.length === 1 ? 'cobro cuadra' : 'cobros cuadran'}`}
            monto={totalAPagar(g.cuadran)}
            abierto={cubeta === 'cuadra'}
          >
            {g.cuadran.map((l) => fila(l))}
          </Pliegue>
        )}
        {ver('porValor') && (
          <Pliegue
            cubeta="cuadra"
            titulo={
              g.porValor.length === 1
                ? '1 cuadra por el valor, con otro nombre'
                : `${g.porValor.length} cuadran por el valor, con otro nombre`
            }
            monto={totalAPagar(g.porValor)}
            abierto={cubeta === 'cuadra' || g.porValor.length <= 5}
            id="por-valor"
          >
            {g.porValor.length > 1 && (
              <li className="flex justify-end px-3 py-2 sm:px-4">
                <Button
                  variant="outline"
                  className="h-11 hover:bg-foreground/5 hover:text-foreground [@media(pointer:fine)]:h-9"
                  disabled={g.porValor.some((l) => a.ocupadas.has(idDe(l)))}
                  onClick={() => a.confirmar(g.porValor)}
                >
                  Están bien los {g.porValor.length}
                </Button>
              </li>
            )}
            {g.porValor.map((l) => fila(l, [esEste(l), noEsEste(l)]))}
          </Pliegue>
        )}
        {ver('aceptados') && (
          <Pliegue
            cubeta="aceptado"
            titulo={`${g.aceptados.length === 1 ? '1 cobro que aceptaste' : `${g.aceptados.length} cobros que aceptaste`}`}
            monto={totalAPagar(g.aceptados)}
            abierto={cubeta === 'aceptado'}
          >
            {g.aceptados.map((l) =>
              fila(
                l,
                boton(idDe(l), 'Deshacer', () =>
                  a.decidir(l.extractoId, l.linea.key, null)
                )
              )
            )}
          </Pliegue>
        )}
        {ver('banco') && (
          <Pliegue
            cubeta="banco"
            titulo="Intereses, seguros y cuota de manejo"
            monto={totalAPagar(g.banco)}
            abierto={cubeta === 'banco'}
          >
            {g.banco.map((l) => fila(l))}
          </Pliegue>
        )}
        {ver('viejos') && (
          <Pliegue
            cubeta="viejo"
            titulo={`${g.viejos.length} compras de antes de usar la app`}
            monto={totalAPagar(g.viejos)}
            abierto={cubeta === 'viejo'}
          >
            {g.viejos.map((l) => fila(l, reclamar(l)))}
          </Pliegue>
        )}
        {!cubeta && g.pagos.length > 0 && (
          <Pliegue
            cubeta="cuadra"
            titulo={`Pagos que recibió el banco${sinRegistrar ? `, ${sinRegistrar} sin registrar` : ''}`}
            monto={null}
            abierto={false}
          >
            {g.pagos.map((l) => fila(l))}
          </Pliegue>
        )}
      </div>
    </div>
  );
}

function Grupo({
  cubeta,
  titulo,
  ayuda,
  lineas,
  accion,
  children,
}: {
  cubeta: Cubeta;
  titulo: string;
  ayuda: string;
  lineas?: LineaConciliada[];
  accion?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section>
      <div className="mb-2 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
        <div>
          <h2 className="flex flex-wrap items-center gap-x-2 text-lg font-semibold">
            <span
              className={cn('h-2.5 w-2.5 rounded-[2px]', CUBETAS[cubeta].barra)}
              aria-hidden
            />
            {titulo}
            {lineas && (
              <span className="whitespace-nowrap font-normal tabular-nums text-muted-foreground">
                {cubeta === 'valor'
                  ? `${formatoPesos(totalPorAclarar(lineas))} de diferencia`
                  : formatoPesos(totalAPagar(lineas))}
              </span>
            )}
          </h2>
          <p className="text-sm text-muted-foreground">{ayuda}</p>
        </div>
        {accion && <div className="flex flex-wrap gap-2">{accion}</div>}
      </div>
      <ul className="divide-y divide-foreground/10 rounded-lg border border-foreground/10">
        {children}
      </ul>
    </section>
  );
}

function Pliegue({
  cubeta,
  titulo,
  monto,
  abierto,
  id,
  children,
}: {
  cubeta: Cubeta;
  titulo: string;
  monto: number | null;
  abierto: boolean;
  id?: string;
  children: React.ReactNode;
}) {
  const [manual, setManual] = useState<boolean | null>(null);
  const ver = manual ?? abierto;
  return (
    <Collapsible
      id={id}
      className="scroll-mt-4"
      open={ver}
      onOpenChange={setManual}
    >
      <CollapsibleTrigger className="flex min-h-14 w-full items-center gap-2 px-4 text-left transition-colors hover:bg-foreground/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <ChevronRight
          className={cn(
            'h-4 w-4 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none',
            ver && 'rotate-90'
          )}
          aria-hidden
        />
        <span
          className={cn(
            'h-2.5 w-2.5 shrink-0 rounded-[2px]',
            CUBETAS[cubeta].barra
          )}
          aria-hidden
        />
        <span className="font-medium">{titulo}</span>
        {monto !== null && (
          <span className="ml-auto whitespace-nowrap tabular-nums text-muted-foreground">
            {formatoPesos(monto)}
          </span>
        )}
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="divide-y divide-foreground/10 border-t border-foreground/10">
          {children}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}
