'use client';

import { useMemo, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { arregloRegistrar } from '@/lib/conciliacion/arreglos';
import { fechaCorta, formatoPesos } from '@/lib/conciliacion/formato';
import { nombreExtracto } from '@/lib/conciliacion/vinculos';
import { cn } from '@/lib/utils';
import type {
  LineaConciliada,
  RespuestaConciliacion,
} from '@/types/conciliacion';
import type { Category, Period } from '@/types/funds';
import type { GastosCreados, PedidoGasto } from './use-conciliacion';

interface Props {
  lineas: LineaConciliada[];
  datos: RespuestaConciliacion;
  categorias: Category[];
  periodos: Period[];
  alCerrar: () => void;
  alRegistrar: (pedidos: PedidoGasto[]) => Promise<GastosCreados>;
}

interface Borrador {
  descripcion: string;
  categoria: string;
  periodo: string;
}

const idDe = (l: LineaConciliada) => `${l.extractoId}#${l.linea.key}`;

/** Período del mes en que se hizo la compra. */
function periodoDe(fecha: string, periodos: Period[]): string {
  const mes = +fecha.slice(5, 7) - 1;
  const anio = +fecha.slice(0, 4);
  return periodos.find((p) => p.month === mes && p.year === anio)?.id ?? '';
}

/** Registra una o varias compras que el banco cobra y la app no tiene. */
export function Registrar({
  lineas: pedidas,
  datos,
  categorias,
  periodos,
  alCerrar,
  alRegistrar,
}: Props) {
  const [guardadas, setGuardadas] = useState<string[]>([]);
  const lineas = pedidas.filter((l) => !guardadas.includes(idDe(l)));
  const inicial = useMemo(
    () =>
      Object.fromEntries(
        pedidas.map((l) => [
          idDe(l),
          {
            descripcion: l.linea.descripcion,
            categoria: datos.sugerencias[idDe(l)] ?? '',
            periodo: periodoDe(l.linea.fecha, periodos),
          },
        ])
      ) as Record<string, Borrador>,
    // Solo al abrir: recargar datos no debe borrar lo que se está escribiendo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const [borradores, setBorradores] = useState(inicial);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const listas = lineas.filter((l) => {
    const b = borradores[idDe(l)];
    return b.categoria && b.periodo && b.descripcion.trim();
  });
  const cambiar = (id: string, cambio: Partial<Borrador>) =>
    setBorradores((bs) => ({ ...bs, [id]: { ...bs[id], ...cambio } }));

  const guardar = async () => {
    setGuardando(true);
    setError(null);
    const { listos, error: fallo } = await alRegistrar(
      listas.map((l) => {
        const b = borradores[idDe(l)];
        const e = datos.extractos.find((x) => x.id === l.extractoId)!;
        return {
          linea: idDe(l),
          gasto: {
            category_id: b.categoria,
            period_id: b.periodo,
            description: b.descripcion.trim(),
            ...arregloRegistrar(l, e),
          },
        };
      })
    );
    if (!fallo) return alCerrar();
    setGuardadas((xs) => [...xs, ...listos]);
    setError(
      listos.length
        ? `${listos.length === 1 ? 'Se guardó 1' : `Se guardaron ${listos.length}`}. Faltan estos: ${fallo}`
        : fallo
    );
    setGuardando(false);
  };

  const una = lineas.length === 1;
  return (
    <Dialog
      open
      onOpenChange={(abierto) => !abierto && !guardando && alCerrar()}
    >
      <DialogContent
        className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl"
        // Un toque por fuera no bota lo escrito.
        onInteractOutside={(ev) => ev.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>
            {una ? 'Registrar este gasto' : `Registrar ${lineas.length} gastos`}
          </DialogTitle>
          <DialogDescription>
            {una
              ? 'Revisa la categoría antes de guardar.'
              : 'Solo se guardan los que estén completos.'}
          </DialogDescription>
        </DialogHeader>
        <ul className="divide-y divide-foreground/10">
          {lineas.map((l) => {
            const id = idDe(l);
            const b = borradores[id];
            const e = datos.extractos.find((x) => x.id === l.extractoId)!;
            return (
              <li key={id} className="space-y-2 py-4">
                <p className="flex flex-wrap justify-between gap-x-4 text-sm">
                  <span className="text-muted-foreground">
                    {fechaCorta(l.linea.fecha, true)}, {nombreExtracto(e)}
                  </span>
                  <span className="font-medium tabular-nums">
                    {formatoPesos(l.linea.valor)}
                    {(l.linea.cuotas ?? 1) > 1 && ` a ${l.linea.cuotas} cuotas`}
                  </span>
                </p>
                <Input
                  className="h-11"
                  aria-label="Descripción"
                  value={b.descripcion}
                  onChange={(ev) =>
                    cambiar(id, { descripcion: ev.target.value })
                  }
                />
                <div className="grid gap-2 sm:grid-cols-2">
                  <Select
                    value={b.categoria}
                    onValueChange={(v) => cambiar(id, { categoria: v })}
                  >
                    <SelectTrigger
                      className={cn(
                        'h-11',
                        !b.categoria &&
                          'border-amber-600 text-amber-700 dark:border-amber-500 dark:text-amber-400'
                      )}
                      aria-label="Categoría"
                    >
                      <SelectValue placeholder="Elige la categoría" />
                    </SelectTrigger>
                    <SelectContent>
                      {categorias.map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select
                    value={b.periodo}
                    onValueChange={(v) => cambiar(id, { periodo: v })}
                  >
                    <SelectTrigger
                      className={cn(
                        'h-11',
                        !b.periodo &&
                          'border-amber-600 text-amber-700 dark:border-amber-500 dark:text-amber-400'
                      )}
                      aria-label="Período"
                    >
                      <SelectValue placeholder="Elige el período" />
                    </SelectTrigger>
                    <SelectContent>
                      {periodos.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </li>
            );
          })}
        </ul>
        {error && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-400">
            {error}
          </p>
        )}
        <DialogFooter className="sticky -bottom-6 -mx-6 -mb-6 items-center gap-2 border-t border-foreground/10 bg-background px-6 py-4">
          {!una && listas.length < lineas.length && (
            <span className="text-sm text-amber-700 dark:text-amber-400 sm:mr-auto">
              {lineas.length - listas.length === 1
                ? 'Falta 1 por completar'
                : `Faltan ${lineas.length - listas.length} por completar`}
            </span>
          )}
          <Button
            variant="outline"
            className="h-11 w-full sm:w-auto"
            disabled={guardando}
            onClick={alCerrar}
          >
            Cancelar
          </Button>
          <Button
            className="h-11 w-full sm:w-auto"
            disabled={guardando || listas.length === 0}
            onClick={guardar}
          >
            {guardando && <Loader2 className="animate-spin" aria-hidden />}
            {una
              ? 'Registrar'
              : `Registrar ${listas.length} por ${formatoPesos(listas.reduce((s, l) => s + l.linea.valor, 0))}`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
