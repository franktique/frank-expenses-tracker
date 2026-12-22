import {
  COLUMNAR_LIMITS,
  type ColumnarRow,
  type PaymentView,
} from '@/types/columnar-plan';
import { allowsNegative, cellKey } from './cell-key';
import { resolveCell, type GridPosition } from './grid-positions';
import type { CellChangeRecord } from './undo-stack';

export type ParsedAmount =
  | { ok: true; cents: number }
  | { ok: false; reason: 'invalid' | 'negative' | 'decimals' | 'max' }
  | { empty: true };

const invalid = { ok: false, reason: 'invalid' } as const;

// Grupos de miles: el primero de 1–3 dígitos y el resto de exactamente 3.
function isThousandsGrouped(parts: string[]): boolean {
  return (
    parts.length > 1 &&
    /^\d{1,3}$/.test(parts[0]) &&
    parts.slice(1).every((p) => /^\d{3}$/.test(p))
  );
}

/**
 * Parser único de montos escritos o pegados (R6). El punto es separador de
 * miles si todos sus grupos tienen 3 dígitos; la coma es decimal salvo que
 * aparezca más de una vez. Con `allowNegative` acepta `-500` y `(500)`.
 */
export function parsePastedAmount(
  raw: string,
  opts: { allowNegative?: boolean } = {}
): ParsedAmount {
  const s = raw.replace(/[$\s]/g, '');
  if (s === '') return { empty: true };

  const inParens = /^\(.*\)$/.test(s);
  if (s.startsWith('-') || inParens) {
    if (!opts.allowNegative) return { ok: false, reason: 'negative' };
    const abs = parsePastedAmount(inParens ? s.slice(1, -1) : s.slice(1));
    if ('empty' in abs) return invalid;
    if (!abs.ok) return abs.reason === 'negative' ? invalid : abs;
    return { ok: true, cents: abs.cents === 0 ? 0 : -abs.cents };
  }
  if (!/^[0-9.,]+$/.test(s)) return invalid;

  let intPart: string;
  let decPart = '';
  const hasDot = s.includes('.');
  const hasComma = s.includes(',');

  if (hasDot && hasComma) {
    const decSep = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',';
    const thouSep = decSep === '.' ? ',' : '.';
    const idx = s.lastIndexOf(decSep);
    const left = s.slice(0, idx);
    decPart = s.slice(idx + 1);
    if (!/^\d+$/.test(decPart)) return invalid;
    const groups = left.split(thouSep);
    if (left.includes(decSep) || !isThousandsGrouped(groups)) return invalid;
    intPart = groups.join('');
  } else if (hasDot) {
    const parts = s.split('.');
    if (
      parts.length === 2 &&
      /^\d+$/.test(parts[0]) &&
      /^\d{1,2}$/.test(parts[1])
    ) {
      [intPart, decPart] = parts;
    } else if (isThousandsGrouped(parts)) {
      intPart = parts.join('');
    } else {
      return invalid;
    }
  } else if (hasComma) {
    const parts = s.split(',');
    if (parts.length === 2) {
      if (!/^\d+$/.test(parts[0]) || !/^\d+$/.test(parts[1])) return invalid;
      [intPart, decPart] = parts;
    } else if (isThousandsGrouped(parts)) {
      intPart = parts.join('');
    } else {
      return invalid;
    }
  } else {
    intPart = s;
  }

  decPart = decPart.replace(/0+$/, '');
  if (decPart.length > COLUMNAR_LIMITS.DECIMALS) {
    return { ok: false, reason: 'decimals' };
  }
  intPart = intPart.replace(/^0+(?=\d)/, '');
  if (intPart.length > 12 || Number(intPart) > COLUMNAR_LIMITS.MAX_AMOUNT) {
    return { ok: false, reason: 'max' };
  }
  return {
    ok: true,
    cents: Number(intPart) * 100 + Number(decPart.padEnd(2, '0')),
  };
}

export type ClipboardBlock =
  | { ok: true; rows: string[][] }
  | { ok: false; reason: 'tooManyRows' | 'tooManyCols' };

/** Texto del portapapeles (TSV de Excel/Sheets) → matriz de strings. */
export function parseClipboardBlock(text: string): ClipboardBlock {
  const lines = text.split(/\r\n|\r|\n/);
  // Excel termina el bloque con un salto de línea.
  if (lines.length > 0 && lines[lines.length - 1] === '') lines.pop();
  if (lines.length > COLUMNAR_LIMITS.MAX_PASTE_ROWS) {
    return { ok: false, reason: 'tooManyRows' };
  }
  const rows = lines.map((l) => l.split('\t'));
  if (rows.some((r) => r.length > COLUMNAR_LIMITS.MAX_PASTE_COLS)) {
    return { ok: false, reason: 'tooManyCols' };
  }
  return { ok: true, rows };
}

export interface PastePlan {
  changes: CellChangeRecord[];
  pasted: number;
  skipped: number;
  skippedHiddenOrCollapsed: boolean;
}

/**
 * Coloca el bloque desde el ancla sobre las filas visibles (en orden) y las
 * posiciones visibles de la grilla: la columna `j` del bloque cae en
 * `positions[c0 + j]`, así que las subcolumnas ocultas y los años colapsados
 * no reciben valores. Las posiciones no editables (Crédito de ingresos y
 * ahorros, Total de gastos) y lo que excede la grilla se descartan y cuentan
 * como omitidos.
 */
export function planPaste(
  block: string[][],
  anchor: { rowId: string } & GridPosition,
  rows: readonly Pick<ColumnarRow, 'id' | 'section'>[],
  positions: readonly GridPosition[],
  opts: {
    cells: ReadonlyMap<string, number>;
    paymentView: PaymentView;
    allRowIds?: readonly string[];
  }
): PastePlan {
  const result: PastePlan = {
    changes: [],
    pasted: 0,
    skipped: 0,
    skippedHiddenOrCollapsed: false,
  };
  const r0 = rows.findIndex((r) => r.id === anchor.rowId);
  const c0 = positions.findIndex(
    (p) => p.monthKey === anchor.monthKey && p.slot === anchor.slot
  );
  if (r0 < 0 || c0 < 0) return result;

  let lastRowIdx = r0;
  block.forEach((line, i) => {
    line.forEach((raw, j) => {
      const row = rows[r0 + i];
      const parsed = parsePastedAmount(raw, {
        allowNegative: !!row && allowsNegative(row),
      });
      if ('empty' in parsed) return;
      const position = positions[c0 + j];
      const target =
        row && position && resolveCell(row, position, opts.paymentView);
      if (!target || !target.editable || !parsed.ok) {
        result.skipped += 1;
        return;
      }
      lastRowIdx = Math.max(lastRowIdx, r0 + i);
      result.pasted += 1;
      const paymentType = target.storage[0];
      const before =
        opts.cells.get(cellKey(row.id, target.monthKey, paymentType)) ?? 0;
      if (before !== parsed.cents) {
        result.changes.push({
          rowId: row.id,
          monthKey: target.monthKey,
          paymentType,
          before,
          after: parsed.cents,
        });
      }
    });
  });

  if (opts.allRowIds) {
    const visible = new Set(rows.map((r) => r.id));
    const from = opts.allRowIds.indexOf(anchor.rowId);
    const to = opts.allRowIds.indexOf(rows[lastRowIdx].id);
    if (from >= 0 && to >= from) {
      result.skippedHiddenOrCollapsed = opts.allRowIds
        .slice(from, to + 1)
        .some((id) => !visible.has(id));
    }
  }
  return result;
}
