/** Emparejamiento óptimo: cada lado se usa a lo sumo una vez. */
export interface Edge {
  line: string;
  expense: string;
  weight: number;
}

/**
 * Empareja para que el peso total sea máximo. Con cobros repetidos (ocho
 * peajes iguales en el mes) un emparejamiento codicioso los cruza y deja
 * alguno sin pareja; por eso se resuelve como asignación.
 */
export function assign(edges: Edge[]): Map<string, string> {
  const result = new Map<string, string>();
  for (const group of components(edges)) {
    resolve(group).forEach((g, l) => result.set(l, g));
  }
  return result;
}

function components(edges: Edge[]): Edge[][] {
  const parent = new Map<string, string>();
  const root = (x: string): string => {
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r)!;
    parent.set(x, r);
    return r;
  };
  const ensure = (x: string) => parent.has(x) || parent.set(x, x);
  for (const a of edges) {
    const l = `l:${a.line}`;
    const g = `g:${a.expense}`;
    ensure(l);
    ensure(g);
    parent.set(root(l), root(g));
  }
  const groups = new Map<string, Edge[]>();
  for (const a of edges) {
    const r = root(`l:${a.line}`);
    const group = groups.get(r);
    if (group) group.push(a);
    else groups.set(r, [a]);
  }
  return [...groups.values()];
}

/** Método húngaro sobre un componente. Columnas extra = "sin pareja". */
function resolve(edges: Edge[]): Map<string, string> {
  const lines = [...new Set(edges.map((a) => a.line))].sort();
  const expenses = [...new Set(edges.map((a) => a.expense))].sort();
  const n = lines.length;
  const m = expenses.length + n;
  const FORBIDDEN = 1e9;
  const iL = new Map(lines.map((x, i) => [x, i]));
  const iG = new Map(expenses.map((x, i) => [x, i]));

  const cost: number[][] = lines.map(() =>
    Array.from({ length: m }, (_, j) => (j < expenses.length ? FORBIDDEN : 0))
  );
  for (const a of edges) {
    const i = iL.get(a.line)!;
    const j = iG.get(a.expense)!;
    cost[i][j] = Math.min(cost[i][j], -a.weight);
  }

  const u = new Array(n + 1).fill(0);
  const v = new Array(m + 1).fill(0);
  const p = new Array(m + 1).fill(0);
  const path = new Array(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const min = new Array(m + 1).fill(Infinity);
    const seenAt = new Array(m + 1).fill(false);
    do {
      seenAt[j0] = true;
      const i0 = p[j0];
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= m; j++) {
        if (seenAt[j]) continue;
        const current = cost[i0 - 1][j - 1] - u[i0] - v[j];
        if (current < min[j]) {
          min[j] = current;
          path[j] = j0;
        }
        if (min[j] < delta) {
          delta = min[j];
          j1 = j;
        }
      }
      for (let j = 0; j <= m; j++) {
        if (seenAt[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else {
          min[j] -= delta;
        }
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = path[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0);
  }

  const pairs = new Map<string, string>();
  for (let j = 1; j <= expenses.length; j++) {
    if (p[j] > 0 && cost[p[j] - 1][j - 1] < 0) {
      pairs.set(lines[p[j] - 1], expenses[j - 1]);
    }
  }
  return pairs;
}
