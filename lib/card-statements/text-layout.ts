export interface Cell {
  x: number;
  y: number;
  text: string;
}

/** Renglones de una página, de arriba abajo; celdas de izquierda a derecha. */
export interface TextRow {
  y: number;
  cells: Cell[];
  text: string;
}

export type Page = TextRow[];

const Y_TOLERANCE = 1.6;

/** Agrupa celdas sueltas en renglones por su altura en la página. */
export function groupRows(cells: Cell[]): Page {
  const order = [...cells].sort((a, b) => b.y - a.y || a.x - b.x);
  const textRows: TextRow[] = [];
  for (const cell of order) {
    const last = textRows[textRows.length - 1];
    if (last && Math.abs(last.y - cell.y) <= Y_TOLERANCE) {
      last.cells.push(cell);
    } else {
      textRows.push({ y: cell.y, cells: [cell], text: '' });
    }
  }
  for (const r of textRows) {
    r.cells.sort((a, b) => a.x - b.x);
    r.text = r.cells
      .map((c) => c.text)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  return textRows;
}
