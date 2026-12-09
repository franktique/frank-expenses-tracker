export interface Celda {
  x: number;
  y: number;
  texto: string;
}

/** Renglones de una página, de arriba abajo; celdas de izquierda a derecha. */
export interface Renglon {
  y: number;
  celdas: Celda[];
  texto: string;
}

export type Pagina = Renglon[];

const TOLERANCIA_Y = 1.6;

/** Agrupa celdas sueltas en renglones por su altura en la página. */
export function agruparRenglones(celdas: Celda[]): Pagina {
  const orden = [...celdas].sort((a, b) => b.y - a.y || a.x - b.x);
  const renglones: Renglon[] = [];
  for (const celda of orden) {
    const ultimo = renglones[renglones.length - 1];
    if (ultimo && Math.abs(ultimo.y - celda.y) <= TOLERANCIA_Y) {
      ultimo.celdas.push(celda);
    } else {
      renglones.push({ y: celda.y, celdas: [celda], texto: '' });
    }
  }
  for (const r of renglones) {
    r.celdas.sort((a, b) => a.x - b.x);
    r.texto = r.celdas
      .map((c) => c.texto)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  return renglones;
}
