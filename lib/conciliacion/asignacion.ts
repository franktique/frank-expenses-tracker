/** Emparejamiento óptimo: cada lado se usa a lo sumo una vez. */
export interface Arista {
  linea: string;
  gasto: string;
  peso: number;
}

/**
 * Empareja para que el peso total sea máximo. Con cobros repetidos (ocho
 * peajes iguales en el mes) un emparejamiento codicioso los cruza y deja
 * alguno sin pareja; por eso se resuelve como asignación.
 */
export function asignar(aristas: Arista[]): Map<string, string> {
  const resultado = new Map<string, string>();
  for (const grupo of componentes(aristas)) {
    resolver(grupo).forEach((g, l) => resultado.set(l, g));
  }
  return resultado;
}

function componentes(aristas: Arista[]): Arista[][] {
  const padre = new Map<string, string>();
  const raiz = (x: string): string => {
    let r = x;
    while (padre.get(r) !== r) r = padre.get(r)!;
    padre.set(x, r);
    return r;
  };
  const alta = (x: string) => padre.has(x) || padre.set(x, x);
  for (const a of aristas) {
    const l = `l:${a.linea}`;
    const g = `g:${a.gasto}`;
    alta(l);
    alta(g);
    padre.set(raiz(l), raiz(g));
  }
  const grupos = new Map<string, Arista[]>();
  for (const a of aristas) {
    const r = raiz(`l:${a.linea}`);
    const grupo = grupos.get(r);
    if (grupo) grupo.push(a);
    else grupos.set(r, [a]);
  }
  return [...grupos.values()];
}

/** Método húngaro sobre un componente. Columnas extra = "sin pareja". */
function resolver(aristas: Arista[]): Map<string, string> {
  const lineas = [...new Set(aristas.map((a) => a.linea))].sort();
  const gastos = [...new Set(aristas.map((a) => a.gasto))].sort();
  const n = lineas.length;
  const m = gastos.length + n;
  const PROHIBIDO = 1e9;
  const iL = new Map(lineas.map((x, i) => [x, i]));
  const iG = new Map(gastos.map((x, i) => [x, i]));

  const costo: number[][] = lineas.map(() =>
    Array.from({ length: m }, (_, j) => (j < gastos.length ? PROHIBIDO : 0))
  );
  for (const a of aristas) {
    const i = iL.get(a.linea)!;
    const j = iG.get(a.gasto)!;
    costo[i][j] = Math.min(costo[i][j], -a.peso);
  }

  const u = new Array(n + 1).fill(0);
  const v = new Array(m + 1).fill(0);
  const p = new Array(m + 1).fill(0);
  const camino = new Array(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    p[0] = i;
    let j0 = 0;
    const min = new Array(m + 1).fill(Infinity);
    const visto = new Array(m + 1).fill(false);
    do {
      visto[j0] = true;
      const i0 = p[j0];
      let delta = Infinity;
      let j1 = 0;
      for (let j = 1; j <= m; j++) {
        if (visto[j]) continue;
        const actual = costo[i0 - 1][j - 1] - u[i0] - v[j];
        if (actual < min[j]) {
          min[j] = actual;
          camino[j] = j0;
        }
        if (min[j] < delta) {
          delta = min[j];
          j1 = j;
        }
      }
      for (let j = 0; j <= m; j++) {
        if (visto[j]) {
          u[p[j]] += delta;
          v[j] -= delta;
        } else {
          min[j] -= delta;
        }
      }
      j0 = j1;
    } while (p[j0] !== 0);
    do {
      const j1 = camino[j0];
      p[j0] = p[j1];
      j0 = j1;
    } while (j0);
  }

  const pares = new Map<string, string>();
  for (let j = 1; j <= gastos.length; j++) {
    if (p[j] > 0 && costo[p[j] - 1][j - 1] < 0) {
      pares.set(lineas[p[j] - 1], gastos[j - 1]);
    }
  }
  return pares;
}
