'use client';

import { fechaCorta, formatoPesos } from '@/lib/conciliacion/formato';
import { nombreExtracto, nombreTarjeta } from '@/lib/conciliacion/vinculos';
import { cn } from '@/lib/utils';
import type {
  ExtractoGuardado,
  GastoRegistrado,
  LineaConciliada,
  TarjetaApp,
} from '@/types/conciliacion';

/** Dónde quedó registrado un gasto, en palabras. */
export function lugarDe(g: GastoRegistrado, tarjetas: TarjetaApp[]): string {
  if (g.metodo === 'cash') return 'como efectivo';
  if (g.metodo === 'debit') return 'como débito';
  const t = tarjetas.find((x) => x.id === g.creditCardId);
  return t
    ? `en ${nombreTarjeta(t.banco, t.ultimos4)}`
    : 'sin decir en qué tarjeta';
}

/** La prueba de por qué esta línea está donde está. */
function evidencia(l: LineaConciliada, tarjetas: TarjetaApp[]): string[] {
  const textos = l.alertas.map((a) => a.texto);
  const [g] = l.gastos;
  if (l.decision === 'correcto' && l.veredicto !== 'cuadra') {
    textos.push('La marcaste como correcta.');
  }
  if (l.candidato) {
    const x = l.candidato;
    textos.push(
      `Tienes "${x.descripcion}", ${formatoPesos(x.monto)}, ${fechaCorta(x.fecha)}, ${lugarDe(x, tarjetas)}. ¿Es este?`
    );
  }
  if (!g) return textos;
  const registrado = `"${g.descripcion}", ${formatoPesos(g.monto)}, ${fechaCorta(g.fecha)}`;
  switch (l.veredicto) {
    case 'tarjeta_equivocada':
      textos.push(
        `${l.soloPorValor ? 'Con otro nombre, la' : 'La'} registraste ${lugarDe(g, tarjetas)}: ${registrado}.`
      );
      break;
    case 'monto_distinto':
      textos.push(
        `Registraste ${registrado}: ${formatoPesos(Math.abs(l.linea.valor - g.monto))} ${g.monto < l.linea.valor ? 'menos' : 'más'}.`
      );
      break;
    case 'cuadra':
      textos.push(
        l.gastos.length > 1
          ? `Repartida en ${l.gastos.length} gastos tuyos: ${l.gastos.map((x) => `"${x.descripcion}"`).join(' y ')}.`
          : l.soloPorValor
            ? `Coincide el valor y la fecha, pero la llamaste ${registrado}.`
            : `Registrada: ${registrado}, en ${g.periodo}.`
      );
      break;
    case 'pago':
      textos.push(`Registrado: ${registrado}.`);
      break;
  }
  return textos;
}

export function Fila({
  l,
  extracto,
  tarjetas,
  acciones,
}: {
  l: LineaConciliada;
  extracto: ExtractoGuardado;
  tarjetas: TarjetaApp[];
  acciones?: React.ReactNode;
}) {
  const { linea } = l;
  const aCuotas = (linea.cuotas ?? 1) > 1;
  const pruebas = evidencia(l, tarjetas);
  const notas = aCuotas || linea.prepagada || pruebas.length > 0;
  return (
    <li
      data-fila={`${l.extractoId}#${linea.key}`}
      className="grid grid-cols-[3.25rem_minmax(0,1fr)_auto] items-baseline gap-x-3 px-3 py-3 sm:px-4 [@container(min-width:42rem)]:grid-cols-[3.25rem_minmax(0,1fr)_auto_7rem] [@container(min-width:42rem)]:items-center [@container(min-width:42rem)]:gap-x-4"
    >
      <span className="text-sm tabular-nums text-muted-foreground">
        {fechaCorta(linea.fecha)}
      </span>
      <div className="min-w-0">
        <p className="break-words font-medium">
          {linea.descripcion}
          <span className="block text-sm font-normal text-muted-foreground [@container(min-width:56rem)]:ml-2 [@container(min-width:56rem)]:inline">
            {nombreExtracto(extracto)}
          </span>
        </p>
      </div>
      <span
        className={cn(
          'whitespace-nowrap text-right font-medium tabular-nums [@container(min-width:42rem)]:col-start-4 [@container(min-width:42rem)]:row-[1/span_2] [@container(min-width:42rem)]:self-center',
          linea.tipo === 'pago' && 'text-emerald-700 dark:text-emerald-400'
        )}
      >
        {linea.tipo === 'pago'
          ? `-${formatoPesos(linea.valor)}`
          : formatoPesos(linea.prepagada ? linea.valor : l.aPagar)}
      </span>
      {notas && (
        <div className="col-span-3 mt-1 max-w-2xl space-y-0.5 text-sm text-muted-foreground sm:col-[2/4] [@container(min-width:42rem)]:col-[2/3] [@container(min-width:42rem)]:row-start-2">
          {aCuotas && (
            <p className="tabular-nums">
              Cuota {linea.cuota} de {linea.cuotas} de una compra de{' '}
              {formatoPesos(linea.valor)}
              {linea.interes > 0 &&
                `, con ${formatoPesos(linea.interes)} de interés`}
            </p>
          )}
          {linea.prepagada && <p>Ya la habías abonado antes del corte.</p>}
          {pruebas.map((t) => (
            <p key={t}>{t}</p>
          ))}
        </div>
      )}
      {acciones && <AccionesFila>{acciones}</AccionesFila>}
    </li>
  );
}

/** Los botones de una fila: debajo en el teléfono, al lado en pantalla grande. */
export function AccionesFila({ children }: { children: React.ReactNode }) {
  return (
    <div className="col-span-3 mt-2 flex flex-wrap gap-1 empty:hidden sm:col-[2/4] sm:gap-2 [@container(min-width:42rem)]:col-[3/4] [@container(min-width:42rem)]:row-[1/span_2] [@container(min-width:42rem)]:mt-0 [@container(min-width:42rem)]:justify-end [@container(min-width:42rem)]:self-center">
      {children}
    </div>
  );
}
