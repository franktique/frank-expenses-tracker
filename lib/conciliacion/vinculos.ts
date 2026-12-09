import {
  BANCO_LABELS,
  type ExtractoLeido,
  type TarjetaApp,
} from '@/types/conciliacion';

const normal = (t: string) =>
  t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const tienePalabra = (texto: string, palabra: string) =>
  normal(texto)
    .split(/[^a-z0-9]+/)
    .includes(palabra);

const PALABRA_BANCO = {
  nu: 'nu',
  falabella: 'falabella',
  davivienda: 'davivienda',
};

/** Tarjetas de la app que son la del extracto, por sus últimos 4 dígitos. */
export function tarjetasDe(
  e: Pick<ExtractoLeido, 'banco' | 'numeros'>,
  tarjetas: TarjetaApp[]
): TarjetaApp[] {
  const iguales = tarjetas.filter((t) => e.numeros.includes(t.ultimos4));
  const delBanco = iguales.filter((t) =>
    e.banco === 'nu'
      ? /^nu/.test(normal(t.banco))
      : normal(t.banco).includes(PALABRA_BANCO[e.banco])
  );
  return delBanco.length ? delBanco : iguales.length === 1 ? iguales : [];
}

/**
 * Categoría con la que se paga esta tarjeta. Solo se adivina cuando una gana
 * con claridad; si no, la elige el dueño.
 */
export function categoriaDePago(
  e: Pick<ExtractoLeido, 'banco' | 'numeros' | 'titular'>,
  categorias: { id: string; name: string }[]
): string | null {
  const nombres = normal(e.titular).split(/\s+/);
  const puntos = categorias
    .map((c) => {
      const digitos = e.numeros.some((n) => c.name.includes(n));
      const banco =
        tienePalabra(c.name, PALABRA_BANCO[e.banco]) ||
        (e.banco === 'falabella' && tienePalabra(c.name, 'cmr')) ||
        (e.banco === 'nu' && tienePalabra(c.name, 'nubank'));
      if (!banco && !digitos) return { id: c.id, p: 0 };
      const dueno = normal(c.name)
        .split(/[^a-z0-9]+/)
        .some((w) => w.length >= 3 && nombres.some((n) => n.startsWith(w)));
      const esTarjeta = /tarjeta|\btc\b|\btdc\b/.test(normal(c.name));
      return {
        id: c.id,
        p:
          (digitos ? 8 : 0) +
          (banco ? 4 : 0) +
          (dueno ? 2 : 0) +
          (esTarjeta ? 1 : 0),
      };
    })
    .filter((x) => x.p > 0)
    .sort((a, b) => b.p - a.p);
  if (!puntos.length) return null;
  if (puntos[1] && puntos[1].p === puntos[0].p) return null;
  return puntos[0].id;
}

export const nombreTarjeta = (banco: string, ultimos4: string) =>
  `${banco} ${ultimos4}`;

export const nombreExtracto = (e: Pick<ExtractoLeido, 'banco' | 'ultimos4'>) =>
  nombreTarjeta(BANCO_LABELS[e.banco], e.ultimos4);
