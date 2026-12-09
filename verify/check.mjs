// Nada se esconde y nada se cuenta dos veces: la conciliación, explorada estado por estado.
//   npx tsx verify/check.mjs
// Los pasos llaman a las funciones reales. Todos los datos son inventados.
import { conciliar, pendiente, pendienteSobrante } from '../lib/conciliacion/conciliar.ts';
import { arregloCorregir, arregloMover, arregloRegistrar } from '../lib/conciliacion/arreglos.ts';
import { agrupar, cubetaDe } from '../components/conciliacion/cubetas.ts';

const num = (value, fallback) => (value === undefined ? fallback : Number(value));
const MAX_STATES = num(process.env.MAX_STATES, 200000);
const MAX_DEPTH = num(process.env.MAX_DEPTH, Infinity);

const linea = (key, fecha, descripcion, valor, x = {}) => ({
  key, tipo: 'compra', fecha, descripcion, valor, cuota: 1, cuotas: 1, capital: valor,
  interes: 0, comision: 0, saldo: 0, tasa: 2, ...x,
});
const extracto = (id, tarjeta, lineas) => ({
  id, banco: 'nu', titular: 'Persona Prueba', ultimos4: id, numeros: [id], desde: '2026-10-20',
  corte: '2026-11-19', vence: '2026-12-09', pagoMinimo: 0, pagoTotal: 0, estado: null, controles: [],
  seccionesAjenas: [], creditCardId: tarjeta, tarjetaIds: [tarjeta], categoriaPagoId: null,
  mesPago: 11, anioPago: 2026, lineas,
});
const EXTRACTOS = [
  extracto('e1', 'c1', [
    linea('A', '2026-11-10', 'Panadería Aurora', 50000),
    linea('B', '2026-11-10', 'Panadería Aurora', 50000),
    linea('M', '2026-11-19', 'Intereses de mora', 900, { tipo: 'mora', cargo: 'interes_mora' }),
    linea('F', '2026-11-19', 'Cuota de manejo', 12000, { tipo: 'cargo', cargo: 'cuota_manejo' }),
    linea('P', '2026-11-05', 'Pago recibido', 70000, { tipo: 'pago' }),
  ]),
  extracto('e2', 'c2', [
    linea('D', '2026-11-12', 'Ferretería Central', 30000),
    // Mismo valor que A y B, en la tarjeta donde está mal puesto el gasto de A.
    linea('R', '2026-11-11', 'Domicilio Veloz', 50000),
  ]),
];
const gasto = (id, fecha, descripcion, monto, creditCardId, metodo = 'credit') => ({
  id, fecha, descripcion, tienda: null, monto, metodo, creditCardId,
  categoriaId: 'k', categoria: 'Varios', periodo: 'Noviembre 2026', pendiente: false,
});
// Lo que el dueño puede anotar a mano, bien o mal, en cualquier momento.
const ANOTAR = {
  repetido: () => gasto('gR', '2026-11-10', 'Panadería Aurora', 50000, 'c1'),
  igual: () => gasto('gI', '2026-11-11', 'Peluquería Sol', 50000, 'c1'),
  ajeno: () => gasto('gX', '2026-11-08', 'Peluquería Sol', 41000, 'c1'),
  efectivo: () => gasto('gE', '2026-11-10', 'Panadería Aurora', 50000, null, 'cash'),
  juntos: () => gasto('gJ', '2026-11-10', 'Panadería Aurora', 100000, 'c1'),
};
const cargaDe = (s, g = s.gastos, es = EXTRACTOS) => ({
  extractos: es, gastos: g, historialDesde: '2026-01-01',
  decisiones: Object.entries(s.dec).map(([id, decision]) => {
    const corte = id.indexOf('#');
    return { extractoId: id.slice(0, corte), key: id.slice(corte + 1), decision };
  }),
});
const memo = new Map();
const ver = (s) => {
  const k = JSON.stringify(s);
  if (!memo.has(k)) memo.set(k, conciliar(cargaDe(s)));
  return memo.get(k);
};
const idDe = (l) => `${l.extractoId}#${l.linea.key}`;
const lineaDe = (s, id) => ver(s).lineas.find((l) => idDe(l) === id);
const extractoDe = (id) => EXTRACTOS.find((e) => id.startsWith(e.id));
const sobra = (s) => ver(s).sobrantes;
const IDS = EXTRACTOS.flatMap((e) => e.lineas.map((l) => `${e.id}#${l.key}`)).sort();
const COMPRAS = ['e1#A', 'e1#B', 'e2#D', 'e2#R'];
const porAclarar = (s) => ver(s).lineas.filter(pendiente).length + sobra(s).filter(pendienteSobrante).length;
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const conGasto = (s, g) => [...s.gastos, g].sort((a, b) => (a.id < b.id ? -1 : 1));
const ordenar = (o) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));

// Pegado mínimo entre los arreglos y los gastos: lo que hace /api/expenses con el cambio.
const aplicarCambio = (s, id, c) => ({
  ...s,
  gastos: s.gastos.map((g) => g.id !== id ? g : {
    ...g,
    creditCardId: c.credit_card_id === undefined ? g.creditCardId : c.credit_card_id,
    metodo: c.payment_method ?? g.metodo,
    monto: c.amount ?? g.monto,
  }),
});

// Cada arreglo cuadra un cobro más y quita una cosa por aclarar. Dos cobros iguales se pueden
// intercambiar entre sí, pero nunca pasarle el arreglo al que el dueño ya había decidido.
const cuadran = (s) => ver(s).lineas.filter((l) => l.veredicto === 'cuadra').length;
const UNA_MENOS = (a, d) =>
  (cuadran(d) === cuadran(a) + 1 && porAclarar(d) === porAclarar(a) - 1) ||
  'el arreglo debe cuadrar un cobro más y quitar una cosa por aclarar';

const model = {
  name: 'conciliación de dos extractos, siete líneas y hasta diez gastos',
  assumptions: [
    'dos tarjetas, dos cobros iguales el mismo día, uno en otra tarjeta y uno con otro valor; los montos grandes se prueban aparte con Jest y los PDF reales',
    'un solo dueño toca la pantalla a la vez, y la base guarda lo que se le pide',
    'el dueño termina por atender cada cosa que la pantalla le muestra (justicia fuerte)',
  ],
  refuses: 'throw',
  init: () => ({
    gastos: [
      gasto('gA', '2026-11-10', 'Panadería Aurora', 50000, 'c2'),
      gasto('gD', '2026-11-12', 'Ferretería Central', 27000, 'c2'),
    ],
    dec: {},
  }),
  terminal: (s) => porAclarar(s) === 0,
  actions: [
    {
      name: 'mover', params: () => IDS,
      pre: (s, id) => s.dec[id] === undefined && lineaDe(s, id).veredicto === 'tarjeta_equivocada',
      apply: (s, id) => {
        const l = lineaDe(s, id);
        return aplicarCambio(s, l.gastos[0]?.id, arregloMover(l, extractoDe(id)));
      },
      post: [
        UNA_MENOS,
        (a, d, id) => {
          const g = lineaDe(a, id).gastos[0];
          return igual(d.gastos, a.gastos.map((x) => x.id === g.id ? { ...x, creditCardId: extractoDe(id).creditCardId, metodo: 'credit' } : x)) || 'mover cambió algo más que la tarjeta de ese gasto';
        },
        (a, d) => igual(a.dec, d.dec) || 'mover no toca las decisiones',
      ],
    },
    {
      name: 'corregir', params: () => IDS,
      pre: (s, id) => s.dec[id] === undefined && lineaDe(s, id).veredicto === 'monto_distinto',
      apply: (s, id) => {
        const l = lineaDe(s, id);
        return aplicarCambio(s, l.gastos[0]?.id, arregloCorregir(l));
      },
      post: [
        (a, d, id) => lineaDe(d, id).veredicto === 'cuadra' || 'corregir debe dejar el cobro cuadrado',
        UNA_MENOS,
        (a, d, id) => {
          const l = lineaDe(a, id);
          return igual(d.gastos, a.gastos.map((x) => x.id === l.gastos[0].id ? { ...x, monto: l.linea.valor } : x)) || 'corregir cambió algo más que el valor de ese gasto';
        },
        (a, d) => igual(a.dec, d.dec) || 'corregir no toca las decisiones',
      ],
    },
    {
      name: 'registrar', params: () => IDS,
      pre: (s, id) => s.dec[id] === undefined && COMPRAS.includes(id) && lineaDe(s, id).gastos.length === 0,
      apply: (s, id) => {
        const l = lineaDe(s, id);
        const n = arregloRegistrar(l, extractoDe(id));
        return { ...s, gastos: conGasto(s, gasto(`n${l.linea.key}`, n.date, l.linea.descripcion, n.amount, n.credit_card_id, n.payment_method)) };
      },
      post: [
        UNA_MENOS,
        (a, d, id) => {
          const l = lineaDe(a, id).linea;
          return igual(d.gastos, conGasto(a, gasto(`n${l.key}`, l.fecha, l.descripcion, l.valor, extractoDe(id).creditCardId))) || 'registrar debe agregar solo ese gasto';
        },
        (a, d) => igual(a.dec, d.dec) || 'registrar no toca las decisiones',
      ],
    },
    {
      name: 'decidir',
      params: () => ['e1#A', 'e1#B', 'e2#D', 'e1#M'].flatMap((id) => [[id, 'correcto'], [id, 'reclamar']]),
      // Se decide sobre lo que la pantalla muestra por aclarar.
      pre: (s, [id]) => s.dec[id] === undefined && (id === 'e1#M' || ['tarjeta_equivocada', 'monto_distinto', 'no_registrado', 'sospechoso'].includes(lineaDe(s, id).veredicto)),
      apply: (s, [id, d]) => {
        if (!pendiente(lineaDe(s, id))) throw new Error('ya está aclarado');
        return { ...s, dec: ordenar({ ...s.dec, [id]: d }) };
      },
      post: [
        (a, d, [id, x]) => igual(d.dec, ordenar({ ...a.dec, [id]: x })) || 'debe guardar solo esa decisión',
        (a, d) => igual(a.gastos, d.gastos) || 'decidir nunca toca un gasto',
        (a, d, [id]) => porAclarar(d) === porAclarar(a) - 1 || 'decidir debe quitar una cosa por aclarar',
      ],
    },
    {
      name: 'deshacer', params: () => ['e1#A', 'e1#B', 'e2#D', 'e1#M'],
      pre: (s, id) => s.dec[id] !== undefined,
      apply: (s, id) => {
        if (lineaDe(s, id).decision === null) throw new Error('no hay nada que deshacer');
        const { [id]: _, ...dec } = s.dec;
        return { ...s, dec };
      },
      post: [
        (a, d, id) => igual(d.dec, Object.fromEntries(Object.entries(a.dec).filter(([k]) => k !== id))) || 'debe quitar solo esa decisión',
        (a, d) => igual(a.gastos, d.gastos) || 'deshacer nunca toca un gasto',
      ],
    },
    {
      // "Borrar el repetido" y "Dejar así" sobre un gasto que ningún banco cobra.
      name: 'quitarSobrante', params: () => ['gA', 'gR', 'gX', 'gE', 'gJ', 'gI', 'nA', 'nB', 'nD', 'nR'],
      optional: true,
      pre: (s, id) => s.gastos.some((g) => g.id === id) && sobra(s).some((x) => x.gasto.id === id),
      apply: (s, id) => {
        if (!sobra(s).some((x) => x.gasto.id === id)) throw new Error('ese gasto sí lo cobran');
        return { ...s, gastos: s.gastos.filter((g) => g.id !== id) };
      },
      post: [
        (a, d, id) => igual(d.gastos, a.gastos.filter((g) => g.id !== id)) || 'debe quitar solo ese gasto',
        (a, d) => igual(a.dec, d.dec) || 'no toca las decisiones',
        (a, d) => ver(a).lineas.every((l) => lineaDe(d, idDe(l)).veredicto === l.veredicto) || 'quitar un sobrante no puede cambiar un cobro',
      ],
    },
    {
      name: 'anotar', params: () => Object.keys(ANOTAR),
      pre: (s, k) => !s.gastos.some((g) => g.id === ANOTAR[k]().id) && Object.keys(s.dec).length === 0,
      apply: (s, k) => {
        const g = ANOTAR[k]();
        if (s.gastos.some((x) => x.id === g.id) || Object.keys(s.dec).length) throw new Error('ya lo anotó');
        return { ...s, gastos: conGasto(s, g) };
      },
      post: [
        (a, d, k) => igual(d.gastos, conGasto(a, ANOTAR[k]())) || 'anotar agrega solo ese gasto',
        (a, d) => igual(a.dec, d.dec) || 'anotar no toca las decisiones',
      ],
    },
  ],
  invariants: [
    { name: 'cada-linea-un-veredicto', holds: (s) => igual(ver(s).lineas.map(idDe).sort(), IDS) || 'hay líneas perdidas o repetidas' },
    {
      name: 'un-gasto-no-respalda-de-mas',
      holds: (s) => s.gastos.every((g) => {
        const suyas = ver(s).lineas.filter((l) => l.gastos.some((x) => x.id === g.id));
        if (suyas.length <= 1) return true;
        return Math.abs(suyas.reduce((t, l) => t + l.linea.valor, 0) - g.monto) <= 100;
      }) || 'un gasto respalda más plata de la que vale',
    },
    {
      name: 'la-plata-suma',
      holds: (s) => {
        const porCubeta = {};
        for (const l of ver(s).lineas) { const c = cubetaDe(l); if (c) porCubeta[c] = (porCubeta[c] ?? 0) + l.aPagar; }
        return Object.values(porCubeta).reduce((a, b) => a + b, 0) === 192900 || 'las cubetas no suman lo que cobra el banco';
      },
    },
    {
      name: 'el-veredicto-dice-la-verdad',
      holds: (s) => ver(s).lineas.every((l) => {
        const tarjeta = extractoDe(l.extractoId).creditCardId;
        const enSuTarjeta = l.gastos.every((g) => g.metodo === 'credit' && g.creditCardId === tarjeta);
        const suma = l.gastos.reduce((t, g) => t + g.monto, 0);
        const compartido = l.gastos.length === 1 && ver(s).lineas.filter((x) => x.gastos.some((g) => g.id === l.gastos[0].id)).length > 1;
        if (!COMPRAS.includes(idDe(l))) return l.veredicto === (l.linea.tipo === 'pago' ? 'pago' : 'cargo_banco');
        switch (l.veredicto) {
          case 'cuadra': return l.gastos.length > 0 && enSuTarjeta && (compartido || suma === l.linea.valor);
          case 'tarjeta_equivocada': return l.gastos.length === 1 && !enSuTarjeta && suma === l.linea.valor;
          case 'monto_distinto': return l.gastos.length === 1 && enSuTarjeta && suma !== l.linea.valor;
          case 'no_registrado': case 'sospechoso': return l.gastos.length === 0;
          default: return false;
        }
      }) || 'un veredicto no corresponde a los gastos que lo respaldan',
    },
    {
      name: 'ningun-gasto-bueno-queda-suelto',
      holds: (s) => {
        const usados = new Set(ver(s).lineas.flatMap((l) => l.gastos.map((g) => g.id)));
        return ver(s).lineas.filter((l) => COMPRAS.includes(idDe(l)) && l.gastos.length === 0)
          .every((l) => !s.gastos.some((g) => !usados.has(g.id) && g.monto === l.linea.valor && g.descripcion === l.linea.descripcion)) || 'dice que falta un gasto que sí existe';
      },
    },
    {
      name: 'el-gasto-que-sobra-se-dice',
      holds: (s) => {
        const usados = new Set(ver(s).lineas.flatMap((l) => [...l.gastos, l.candidato].filter(Boolean).map((g) => g.id)));
        const deben = s.gastos.filter((g) => !usados.has(g.id) && g.metodo === 'credit').map((g) => g.id).sort();
        return igual(sobra(s).map((x) => x.gasto.id).sort(), deben) || 'un gasto que nadie cobra no se muestra, o se muestra uno que sí cobran';
      },
    },
    {
      name: 'todo-se-ve-una-vez',
      holds: (s) => {
        const { sobrantes, ...g } = agrupar(ver(s));
        const pend = ['sospechosos', 'otraTarjeta', 'porConfirmar', 'noRegistrados', 'otroValor', 'saldoMora', 'mora'].flatMap((k) => g[k]).length + sobrantes.length;
        return (igual(Object.values(g).flat().map(idDe).sort(), IDS) && pend === porAclarar(s)) || 'una línea no se ve, se ve dos veces, o el conteo no es lo que se ve';
      },
    },
    {
      name: 'cada-cosa-en-su-lista',
      holds: (s) => {
        const g = agrupar(ver(s));
        const enLista = (id) => Object.keys(g).find((k) => k !== 'sobrantes' && g[k].some((l) => idDe(l) === id));
        return ver(s).lineas.every((l) => {
          const id = idDe(l);
          const [lista, cubeta] =
            id === 'e1#P' ? ['pagos', null]
            : s.dec[id] === 'reclamar' ? ['reclamos', 'reclamo']
            : l.veredicto === 'cuadra' ? [l.soloPorValor && s.dec[id] !== 'correcto' ? 'porValor' : 'cuadran', 'cuadra']
            : s.dec[id] === 'correcto' ? ['aceptados', 'aceptado']
            : id === 'e1#F' ? ['banco', 'banco']
            : id === 'e1#M' ? ['mora', 'alerta']
            : { tarjeta_equivocada: ['otraTarjeta', 'tarjeta'], monto_distinto: ['otroValor', 'valor'], no_registrado: [l.candidato ? 'porConfirmar' : 'noRegistrados', 'falta'], sospechoso: ['sospechosos', 'alerta'] }[l.veredicto] ?? ['?', '?'];
          return enLista(id) === lista && cubetaDe(l) === cubeta;
        }) || 'un cobro salió en la lista o el color que no es';
      },
    },
    {
      name: 'el-repetido-se-nombra',
      // Sobra un gasto igual a otro que sí cobran: es un repetido. Cualquier otro, no.
      holds: (s) => sobra(s).every((x) => {
        const igualCobrado = ver(s).lineas.some((l) => l.gastos.some((g) => g.monto === x.gasto.monto && g.descripcion === x.gasto.descripcion));
        return x.tipo === (igualCobrado ? 'duplicado_app' : 'no_cobrado');
      }) || 'llama repetido a lo que no es, o al revés',
    },
    {
      name: 'el-nombre-manda',
      // Un cobro que solo coincide en el valor nunca se queda con el gasto de otro cobro que sí se llama así.
      holds: (s) => ver(s).lineas.every((l) => l.gastos.every((g) =>
        g.descripcion === l.linea.descripcion ||
        ver(s).lineas.every((x) => x.gastos.length > 0 || x.linea.descripcion !== g.descripcion || x.linea.valor !== g.monto) )) || 'un cobro ajeno se quedó con el gasto de otro',
    },
    {
      name: 'lo-dudoso-se-dice',
      holds: (s) => ver(s).lineas.every((l) => l.soloPorValor === (['cuadra', 'tarjeta_equivocada'].includes(l.veredicto) && l.gastos.some((g) => g.descripcion !== l.linea.descripcion))) || 'se emparejó con otro nombre y no lo dice',
    },
    {
      name: 'el-orden-no-importa',
      holds: (s) => {
        const al = conciliar(cargaDe(s, [...s.gastos].reverse(), [...EXTRACTOS].reverse()));
        const firma = (r) => r.lineas.map((l) => `${idDe(l)}:${l.veredicto}`).sort();
        return igual(firma(al), firma(ver(s))) || 'el orden de los datos cambia el resultado';
      },
    },
    {
      name: 'doble-cobro-se-avisa',
      holds: (s) => ver(s).lineas.every((l) => {
        const doble = l.alertas.some((a) => a.tipo === 'doble_cobro');
        const esperado = ['e1#A', 'e1#B'].includes(idDe(l)) && l.gastos.length === 0;
        return doble === esperado && (!esperado || l.veredicto === 'sospechoso');
      }) || 'el doble cobro se avisa de más o de menos',
    },
  ],
  liveness: [
    { name: 'todo-se-puede-aclarar', from: (s) => porAclarar(s) > 0, to: (s) => porAclarar(s) === 0 },
  ],
};

// ---- ENGINE. No need to edit below this line. ----
// The version of this engine. A project that copied an older one keeps working, and meets the newer checks when it copies this one again.
// To upgrade, replace everything below the ENGINE line and keep the implementation and the model. Nothing here needs a line above it
// except MAX_STATES and MAX_DEPTH, which every engine has read from there.
const ENGINE_VERSION = 2;
// A limit is a whole number, or the run is refused with the name of the limit and what was given. A typo must not switch a bound off, and a
// 0 must not quietly become another number. Infinity is the one way to say that there is no limit.
const settingProblems = [];
const setting = (name, fallback, least, whole = true) => {
  const text = process.env[name];
  if (text === undefined) return fallback;
  const value = Number(text);
  if (text.trim() !== '' && (whole ? Number.isInteger(value) : Number.isFinite(value)) && value >= least) return value;
  settingProblems.push(`${name} is ${whole ? 'a whole number' : 'a number'} from ${least}, and it is ${JSON.stringify(text)}`);
  return fallback;
};
for (const [name, value, least] of [['MAX_STATES', MAX_STATES, 1], ['MAX_DEPTH', MAX_DEPTH, 0]]) {
  if (process.env[name] !== undefined && value !== Infinity && !(Number.isInteger(value) && value >= least)) settingProblems.push(`${name} is a whole number from ${least}, and it is ${JSON.stringify(process.env[name])}`);
}
const MAX_PINS = setting('MAX_PINS', 2000, 1); // how many transitions of one step the pinned check asks about
const MAX_OFF_MODEL = setting('MAX_OFF_MODEL', 2000, 1); // how many states are followed after the code accepts a step the model forbids
const PROGRESS_SECONDS = setting('PROGRESS_SECONDS', 15, 0, false); // 0 is off
if (settingProblems.length) {
  console.error(`The settings cannot be read.\n${settingProblems.map((problem) => `  ${problem}`).join('\n')}`);
  process.exit(2);
}
const startedAt = Date.now();
let lastSaid = startedAt;
// A long run says that it is alive, on stderr so the answer on stdout stays clean. The explorer is one synchronous loop, so it asks the clock itself.
function progress(what) {
  if (!PROGRESS_SECONDS) return;
  const now = Date.now();
  if (now - lastSaid < PROGRESS_SECONDS * 1000) return;
  lastSaid = now;
  process.stderr.write(`still going after ${Math.round((now - startedAt) / 1000)} s: ${what()}\n`);
}
// A model that cannot be run is refused with a sentence and exit 2, before anything is said about it.
const cannotRead = (what) => { console.error(`The model cannot be read.\n  ${what}`); process.exit(2); };
const why = (error) => (error instanceof Error ? error.message : String(error));
const canon = (value) => {
  try {
    return JSON.stringify(value, (key, item) => (item && typeof item === 'object' && !Array.isArray(item)
      ? Object.fromEntries(Object.keys(item).sort().map((name) => [name, item[name]]))
      : item));
  } catch (error) {
    return cannotRead(`a state or a value is not plain JSON data, and states are compared as text: ${why(error)}`);
  }
};
const say = (value) => { const text = JSON.stringify(value) ?? String(value); return text.length > 150 ? `${text.slice(0, 147)}...` : text; };
const labelOf = (action, param) => (param === undefined ? action.name : `${action.name}(${JSON.stringify(param)})`);
const english = (list) => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);
const verdict = (value) => (value === true || value === undefined ? null : typeof value === 'string' ? value : 'it is false');
// The model's own functions can throw. In a check of a state the run reached, a throw is that check failing, as a sentence with the step that led there.
// In the definition of the model (init, params, pre, terminal, a liveness test) it is a model that cannot be read, and nothing is said about it.
const thrown = (error) => `it threw: ${why(error)}`;
// A postcondition is one function or a list of clauses. The first clause that does not hold is the answer, as its sentence.
const firstBad = (post, ...args) => {
  for (const clause of [post ?? []].flat()) {
    let bad;
    try { bad = verdict(clause(...args)); } catch (error) { bad = thrown(error); }
    if (bad) return bad;
  }
  return null;
};
const invariantBad = (invariant, state) => { try { return verdict(invariant.holds(state)); } catch (error) { return thrown(error); } };
const reasoned = (value) => typeof value === 'string' && value.trim().length >= 12;

// A model that cannot be read is refused before anything is explored. An opt-out is a sentence with a reason, never a bare false.
const REFUSALS = ['either', 'throw', 'unchanged'];
const refusalOf = (action) => { const style = action.refuses ?? model.refuses ?? 'either'; return style === true ? 'either' : style; };
const problems = [];
if (model.refuses !== undefined && !REFUSALS.includes(model.refuses)) problems.push(`refuses on the model is 'throw', 'unchanged' or 'either', and it is ${say(model.refuses)}`);
if (model.pinned !== undefined && !reasoned(model.pinned)) problems.push('pinned on the model takes a sentence that says why the changed fields are not asked about. Leave it out to keep the check on');
for (const action of model.actions) {
  const at = `the step ${action.name}: `;
  if (![undefined, true, false, ...REFUSALS].includes(action.refuses)) problems.push(`${at}refuses is 'throw', 'unchanged', 'either' or false, and it is ${say(action.refuses)}`);
  if (action.leavesOut !== undefined && !reasoned(action.leavesOut)) problems.push(`${at}leavesOut takes a sentence that says why the values are left out. Leave it out to keep the check on`);
  if (action.pinned !== undefined && !reasoned(action.pinned)) problems.push(`${at}pinned takes a sentence that says why the changed fields are not asked about. Leave it out to keep the check on`);
  if (action.free !== undefined && (!action.free || typeof action.free !== 'object' || Array.isArray(action.free) || !Object.values(action.free).every(reasoned))) problems.push(`${at}free is { field: 'why' }, a sentence for each field`);
}
if (problems.length) {
  console.error(`The model cannot be read.\n${problems.map((problem) => `  ${problem}`).join('\n')}`);
  process.exit(2);
}

const keys = [];
const states = [];
const depths = [];
const out = [];
const parent = [];
const off = []; // true for a state that exists only because the code accepted a step the model forbids, or that came from one
const seen = new Map();
let truncated = false;
const stoppedBy = new Set(); // which limit ended the search: states, depth or off-model
let offCount = 0;
let transitions = 0;

const results = new Map(); // check name -> { ok, detail, trace, count }
const register = (name) => { if (!results.has(name)) results.set(name, { ok: true, more: 0, count: 0 }); return results.get(name); };
// The steps to a failure are built only for the first one, because a long run of failures must not cost a path each.
function fail(name, message, at, extra) {
  const entry = register(name);
  if (!entry.ok) { entry.more += 1; return; }
  entry.ok = false;
  entry.message = message;
  entry.labels = at === null ? [] : [...pathTo(at), ...(extra ? [extra] : [])];
  entry.at = at;
}
const pathTo = (index) => { const labels = []; for (let at = index; parent[at]; at = parent[at][0]) labels.unshift(parent[at][1]); return labels; };

function discover(state, from, label) {
  const key = canon(state);
  const known = seen.get(key);
  if (known !== undefined) return known;
  // A guard that is missing can let the code open an endless set of states, such as a payment that may be negative. The ones that come from a
  // step the model forbids are followed so the invariants judge them, up to MAX_OFF_MODEL, and the search says it was cut there.
  const outside = (typeof label === 'string' && label.startsWith('!')) || (from !== null && off[from]);
  if (outside && offCount >= MAX_OFF_MODEL) { truncated = true; stoppedBy.add('off-model'); return -1; }
  if (states.length >= MAX_STATES) { truncated = true; stoppedBy.add('states'); return -1; }
  const index = states.length;
  seen.set(key, index);
  keys.push(key);
  states.push(state);
  depths.push(from === null ? 0 : depths[from] + 1);
  out.push([]);
  off.push(outside);
  if (outside) offCount += 1;
  parent.push(from === null ? null : [from, label]);
  return index;
}

let initial;
try { initial = model.init(); } catch (error) { cannotRead(`init threw: ${why(error)}`); }
const startStates = Array.isArray(initial) ? initial : [initial];
for (const state of startStates) discover(state, null, null);
// The pinned check asks about fields, so it needs states that have them.
const fielded = startStates.every((state) => Boolean(state) && typeof state === 'object' && !Array.isArray(state));
// A step that hands back nothing, or a thing that is not a state, has not made a state. It is reported, and no state is followed from it.
const isState = (value) => value !== undefined && (!fielded || (value !== null && typeof value === 'object' && !Array.isArray(value)));
for (const invariant of model.invariants ?? []) register('inv:' + invariant.name);
for (const action of model.actions) {
  register('guard:' + action.name);
  register('post:' + action.name);
  if (fielded) register('pinned:' + action.name);
  if (action.params) register('values:' + action.name);
}
register('pure');
register('deadlock');
register('coverage');
const fired = new Set();
const terminal = model.terminal ?? (() => false);
const stops = (state) => { try { return Boolean(terminal(state)); } catch (error) { return cannotRead(`terminal threw on ${say(state)}: ${why(error)}`); } };

// Two notebooks the loop fills for the checks that run after it. tried: which values each step was run with, whether pre accepted them, and whether
// they were refused where the step could run (live: pre said yes to some value of the list in that state). A value refused in a state where pre refuses
// every value was refused because of the state, and says nothing about the value. kept: some of the transitions each step made, the state before it,
// the value and the state after it.
const tried = new Map();
const kept = new Map();
const noteTried = (action, param, allowed, live) => {
  const book = tried.get(action.name) ?? new Map();
  tried.set(action.name, book);
  const key = canon(param);
  const row = book.get(key) ?? { value: param, allowed: false, refused: false, live: false };
  if (allowed) row.allowed = true; else if (live) row.refused = true;
  if (live) row.live = true;
  book.set(key, row);
};
const keep = (action, at, param, next) => {
  if (!fielded) return;
  const book = kept.get(action.name) ?? { total: 0, list: [] };
  kept.set(action.name, book);
  book.total += 1;
  if (book.list.length < MAX_PINS) book.list.push({ at, param, next });
};

for (let i = 0; i < states.length; i += 1) {
  let state = states[i];
  if ((i & 15) === 0) progress(() => 'visited ' + i + ' of the ' + states.length + ' states found so far, ' + transitions + ' transitions');
  for (const invariant of model.invariants ?? []) {
    const entry = register('inv:' + invariant.name);
    entry.count += 1;
    const bad = invariantBad(invariant, state);
    if (bad) fail('inv:' + invariant.name, bad, i);
  }
  if (depths[i] >= MAX_DEPTH) { truncated = true; stoppedBy.add('depth'); continue; }
  let enabledCount = 0;
  for (const action of model.actions) {
    const guard = register('guard:' + action.name);
    let list = [undefined];
    if (action.params) {
      try { list = action.params(state); } catch (error) { cannotRead(`the step ${action.name}: params threw on ${say(state)}: ${why(error)}`); }
      if (!Array.isArray(list)) cannotRead(`the step ${action.name}: params returns a list of values, and it returned ${say(list)} on ${say(state)}`);
    }
    // pre answers for every value of the list before any of them is run. The step can run in this state when pre says yes to some value (live),
    // and only then does a refusal of another value say something about that value.
    const answers = list.map((param) => {
      try { return Boolean(action.pre(state, param)); } catch (error) { return cannotRead(`the step ${action.name}: pre threw on ${say(state)}${param === undefined ? '' : ` with ${say(param)}`}: ${why(error)}`); }
    });
    const live = answers.some(Boolean);
    for (const [at, param] of list.entries()) {
      const label = labelOf(action, param);
      const allowed = answers[at];
      // values and pinned ask about the model's own states. A state that exists only because the code accepted a forbidden step would give
      // them values and transitions the model never meant.
      if (action.params && !off[i]) noteTried(action, param, allowed, live);
      if (allowed) {
        enabledCount += 1;
        let next;
        try {
          next = action.apply(state, param);
        } catch (error) {
          fail('guard:' + action.name, 'the model allows ' + label + ' but the implementation refused it: ' + why(error), i, label);
          continue;
        }
        fired.add(action.name);
        if (!isState(next)) {
          fail('post:' + action.name, label + ' returned ' + say(next) + ', and that is not a state' + (fielded ? ' (an object with fields)' : ''), i, label);
          continue;
        }
        guard.count += 1;
        if (canon(state) !== keys[i]) {
          fail('pure', label + ' changed the state it was given. Return a new state and leave the old one alone', i, label);
          states[i] = JSON.parse(keys[i]);
          state = states[i];
        }
        const post = register('post:' + action.name);
        post.count += 1;
        const bad = firstBad(action.post, state, next, param);
        if (bad) fail('post:' + action.name, bad, i, label);
        const target = discover(next, i, label);
        transitions += 1;
        if (target !== -1) out[i].push([label, target]);
        if (!off[i]) keep(action, i, param, next);
      } else if (action.refuses !== false) {
        // How the model wants a refusal to look: an error, the state back as it was, or either one.
        const style = refusalOf(action);
        let applied = null;
        let raised = false;
        try {
          applied = action.apply(state, param);
        } catch {
          raised = true;
        }
        if (canon(state) !== keys[i]) {
          fail('pure', label + ' changed the state it was given although the model refuses it. Return a new state and leave the old one alone', i, label);
          states[i] = JSON.parse(keys[i]);
          state = states[i];
        }
        if (raised) {
          if (style === 'unchanged') fail('guard:' + action.name, 'the model forbids ' + label + ' and expects the state back as it was, but the implementation raised an error', i, label);
          else guard.count += 1;
          continue;
        }
        if (!isState(applied)) {
          fail('guard:' + action.name, 'the model forbids ' + label + ' but the implementation returned ' + say(applied) + ' instead of refusing it, and that is not a state', i, label);
          continue;
        }
        if (canon(applied) === keys[i]) {
          if (style === 'throw') fail('guard:' + action.name, 'the model forbids ' + label + ' and expects an error, but the implementation returned the state unchanged', i, label);
          else guard.count += 1;
        } else {
          fail('guard:' + action.name, 'the model forbids ' + label + ' but the implementation accepted it and changed the state to ' + say(applied), i, label);
          // What the code really does is reachable too, so the invariants judge it. A step the code accepts and the spec forbids is marked with a !.
          const target = discover(applied, i, '!' + label);
          transitions += 1;
          if (target !== -1) out[i].push(['!' + label, target]);
        }
      }
    }
  }
  if (enabledCount === 0 && !stops(state)) fail('deadlock', 'no step is possible and the model does not call this a stopping point', i);
}

const exhaustive = !truncated;
const never = model.actions.filter((action) => !fired.has(action.name) && action.optional !== true).map((action) => action.name);
if (never.length && exhaustive) fail('coverage', 'these steps were never possible in any reachable state: ' + never.join(', ') + '. Check the model, or mark one optional', null);

// values:<step>. A guard is only checked against a value somebody tried, so the list of values is itself checked. A step that is only
// ever tried with 1 to 3 cannot tell a deleted guard from a kept one. Zero, a negative, a fraction and a value past each limit are asked for.
function checkValues(action) {
  const entry = register('values:' + action.name);
  const rows = [...(tried.get(action.name)?.values() ?? [])];
  if (rows.length === 0) { entry.note = 'no value was tried'; return; }
  const shown = say(rows.map((row) => row.value));
  if (action.leavesOut !== undefined) { entry.note = 'tried ' + shown + '. Some kinds of value are left out on purpose: ' + action.leavesOut; return; }
  // A value counts where the step can run. In a state where pre refuses every value the refusal comes from the state, so a fraction that was only
  // offered there never reached the guard that tells a whole number from a fraction.
  const live = rows.filter((row) => row.live);
  if (live.length === 0) { entry.note = 'tried ' + shown + ', but in no state could the step run, so no guard was asked about any of it'; return; }
  // Zero, a negative and a fraction are asked of a step on numbers. A value that is not a number and that the model refuses (a null, an undefined, a word)
  // is a probe of the type test: it is left out of the question and does not switch it off, so a list of 1, 2, 3 and null is asked for the same kinds as
  // a list of 1, 2 and 3. A step that the model lets take a value that is not a number is not a step on numbers. A list with no number in it is one of those,
  // because in a state where the step can run the model accepts some value of the list.
  if (live.some((row) => row.allowed && typeof row.value !== 'number')) { entry.note = 'tried ' + shown + '. They are not all numbers, so zero, a negative and a fraction are not asked for'; return; }
  const numeric = live.filter((row) => typeof row.value === 'number');
  const values = numeric.map((row) => row.value);
  const accepted = numeric.filter((row) => row.allowed).map((row) => row.value);
  const refused = numeric.filter((row) => row.refused).map((row) => row.value);
  const missing = [];
  const deadOnly = [];
  for (const [kind, is] of [['zero', (value) => value === 0], ['a negative', (value) => value < 0], ['a fraction', (value) => Number.isFinite(value) && !Number.isInteger(value)]]) {
    if (values.some((value) => is(value))) continue;
    missing.push(kind);
    if (rows.some((row) => !row.live && typeof row.value === 'number' && is(row.value))) deadOnly.push(kind);
  }
  if (accepted.length) {
    const least = Math.min(...accepted);
    const most = Math.max(...accepted);
    if (!refused.some((value) => value > most)) missing.push('a value above ' + most + ', the most the model allows');
    if (!refused.some((value) => value < least)) missing.push('a value below ' + least + ', the least the model allows');
  }
  if (missing.length) {
    const only = deadOnly.length ? ' where the step can run (' + english(deadOnly) + (deadOnly.length === 1 ? ' was' : ' were') + ' tried only in states where pre refuses every value, which asks no guard anything)' : '';
    fail('values:' + action.name, action.name + ' was tried with ' + shown + ' and the list is missing ' + english(missing) + only + '. A guard against a value nobody tried is never checked, so deleting it would pass. Add the values to params and let pre refuse them, or say why they cannot arrive with leavesOut', null);
    return;
  }
  entry.note = 'tried ' + shown;
}

// pinned:<step>. The value of a field after a step has to be said by a postcondition or an invariant. For every field that a step changed,
// other values are put in its place: the field's own values elsewhere in the model (at most 8 of them), one up and one down for a number, and
// the numbers and words that the postconditions of this step and the invariants write out, since a value the spec names is the one most
// likely to be let through. If one of them passes every postcondition and every invariant, nothing pins the field, and a defect that sets it
// wrongly cannot be seen. It is a sample: a value that is in none of those places is not asked about.
const POOL = 8;
const pool = new Map();
const poolCut = new Set(); // the fields that have more values in the model than the pool took
if (fielded) {
  for (const [at, state] of states.entries()) {
    if (off[at]) continue;
    for (const [field, value] of Object.entries(state)) {
      const book = pool.get(field) ?? new Map();
      pool.set(field, book);
      const key = canon(value);
      if (book.size < POOL) book.set(key, value);
      else if (!book.has(key)) poolCut.add(field);
    }
  }
}
const literalsOf = (fn) => {
  const found = { numbers: [], words: [] };
  let source;
  try { source = String(fn); } catch { return found; }
  for (const match of source.matchAll(/(?<![\w.$])\d+(?:\.\d+)?(?:[eE][+-]?\d+)?(?![\w$])/g)) found.numbers.push(Number(match[0]));
  for (const match of source.matchAll(/'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"/g)) found.words.push(match[1] ?? match[2]);
  return found;
};
const namedBy = (functions) => {
  const named = { numbers: new Set(), words: new Set() };
  for (const fn of functions) {
    const found = literalsOf(fn);
    for (const number of found.numbers) named.numbers.add(number);
    for (const word of found.words) named.words.add(word);
  }
  return named;
};
const invariantNames = namedBy((model.invariants ?? []).map((invariant) => invariant.holds));
function others(field, actual, named) {
  const list = new Map(pool.get(field) ?? []);
  const add = (value) => list.set(canon(value), value);
  if (typeof actual === 'number' && Number.isFinite(actual)) { add(actual + 1); add(actual - 1); for (const number of named.numbers) add(number); for (const number of invariantNames.numbers) add(number); }
  if (typeof actual === 'string') { for (const word of named.words) add(word); for (const word of invariantNames.words) add(word); }
  list.delete(canon(actual));
  return [...list.values()];
}
// A result is noticed when a postcondition of the step or an invariant says no, or throws.
function noticed(action, before, after, param) {
  if (firstBad(action.post, before, after, param)) return true;
  return (model.invariants ?? []).some((invariant) => invariantBad(invariant, after));
}
function checkPinned(action) {
  const entry = register('pinned:' + action.name);
  const reason = action.pinned ?? model.pinned;
  if (reason !== undefined) { entry.note = 'left out on purpose: ' + reason; return; }
  const book = kept.get(action.name);
  if (!book) { entry.note = 'the step never ran, so no field was asked about'; return; }
  const free = action.free ?? {};
  const named = namedBy([action.post ?? []].flat());
  const asked = new Set();
  const loose = new Map();
  let rejected = 0;
  let most = 0; // the most other values any one field was asked about
  let done = 0;
  for (const { at, param, next } of book.list) {
    const before = states[at];
    done += 1;
    if ((done & 7) === 0) progress(() => 'asking which fields ' + action.name + ' pins, ' + done + ' of ' + book.list.length + ' transitions');
    // A result that a postcondition or an invariant already rejects is reported by that check. Putting another value in it says nothing more.
    if (noticed(action, before, next, param)) { rejected += 1; continue; }
    for (const field of new Set([...Object.keys(before), ...Object.keys(next)])) {
      if (canon(before[field]) === canon(next[field]) || Object.hasOwn(free, field)) continue;
      asked.add(field);
      if (loose.has(field)) continue;
      const alternatives = others(field, next[field], named);
      most = Math.max(most, alternatives.length);
      for (const other of alternatives) {
        if (!noticed(action, before, { ...next, [field]: structuredClone(other) }, param)) {
          loose.set(field, { at, label: labelOf(action, param), was: next[field], other });
          break;
        }
      }
    }
  }
  if (loose.size) {
    const found = [...loose];
    const shown = found.slice(0, 3);
    const names = english(shown.map(([field]) => field)) + (found.length > 3 ? ' and ' + (found.length - 3) + (found.length === 4 ? ' more field' : ' more fields') : '');
    const detail = shown.map(([field, at]) => 'after ' + at.label + ' ' + field + ' is ' + say(at.was) + ' and ' + say(at.other) + ' would pass too').join('; ');
    fail('pinned:' + action.name, 'nothing says what ' + names + (found.length === 1 ? ' is' : ' are') + ' after ' + action.name + ': ' + detail + '. Add a postcondition clause for ' + (found.length === 1 ? 'it' : 'them') + ', name the field under free with the reason, or write pinned on the step when all it does is build the input that the invariants judge', shown[0][1].at, shown[0][1].label);
    return;
  }
  const where = book.total > book.list.length ? ' on ' + book.list.length + ' of ' + book.total + ' transitions' : '';
  // Said on every pass, because a pass here is a sample. The values of a field that the model holds more of than the pool does are said to be cut.
  const cut = [...asked].filter((field) => poolCut.has(field));
  const sample = '. Each was asked against up to ' + most + ' other values, a sample and not a proof' + (cut.length ? ', and the model holds more values of ' + english(cut) + ' than the ' + POOL + ' it was asked with' : '');
  entry.note = asked.size ? [...asked].join(', ') + ' pinned' + where + sample : rejected ? 'every transition was already rejected by a postcondition or an invariant, so no field was asked about' : 'the step changes no field';
}
if (fielded) for (const action of model.actions) checkPinned(action);
for (const action of model.actions) if (action.params) checkValues(action);

// Liveness. Strong fairness: a run that avoids to forever must end in a closed set of states that all avoid to.
function components(allowed) {
  const index = new Array(states.length).fill(-1);
  const low = new Array(states.length).fill(0);
  const onStack = new Array(states.length).fill(false);
  const comp = new Array(states.length).fill(-1);
  const stack = [];
  const comps = [];
  let counter = 0;
  for (let root = 0; root < states.length; root += 1) {
    if (!allowed(root) || index[root] !== -1) continue;
    index[root] = low[root] = counter; counter += 1;
    stack.push(root);
    onStack[root] = true;
    const work = [[root, 0]];
    while (work.length) {
      const frame = work[work.length - 1];
      const v = frame[0];
      if (frame[1] < out[v].length) {
        const w = out[v][frame[1]][1];
        frame[1] += 1;
        if (!allowed(w)) continue;
        if (index[w] === -1) {
          index[w] = low[w] = counter; counter += 1;
          stack.push(w);
          onStack[w] = true;
          work.push([w, 0]);
        } else if (onStack[w]) low[v] = Math.min(low[v], index[w]);
      } else {
        work.pop();
        if (work.length) { const u = work[work.length - 1][0]; low[u] = Math.min(low[u], low[v]); }
        if (low[v] === index[v]) {
          const members = [];
          let w;
          do { w = stack.pop(); onStack[w] = false; comp[w] = comps.length; members.push(w); } while (w !== v);
          comps.push(members);
        }
      }
    }
  }
  return { comp, comps };
}

const reverse = states.map(() => []);
states.forEach((_, i) => { for (const [, j] of out[i]) if (j >= 0) reverse[j].push(i); });
let fullGraph = null;

function checkLiveness(property) {
  const name = 'live:' + property.name;
  const entry = register(name);
  if (!exhaustive) { entry.ok = false; entry.message = 'not decided. The exploration stopped at a bound, so a state that looks stuck may only be unexplored. Raise MAX_STATES and MAX_DEPTH, or shrink the model'; entry.labels = []; entry.at = null; return; }
  const asked = (which, state) => {
    try { return Boolean(property[which](state)); } catch (error) { return cannotRead(`the liveness property ${property.name}: ${which} threw on ${say(state)}: ${why(error)}`); }
  };
  const goal = states.map((state) => asked('to', state));
  const from = states.map((state) => asked('from', state));
  const starts = from.map((isFrom, i) => isFrom && !goal[i]);
  const count = from.filter(Boolean).length;
  entry.count = count;
  if (count === 0) { entry.ok = false; entry.message = 'vacuous. No reachable state satisfies from, so nothing was checked'; entry.labels = []; entry.at = null; return; }
  const seeds = new Set();
  if ((property.fairness ?? 'strong') === 'strong') {
    fullGraph ??= components(() => true);
    fullGraph.comps.forEach((members, id) => {
      const closed = members.every((v) => out[v].every(([, w]) => fullGraph.comp[w] === id));
      if (closed && members.every((v) => !goal[v])) for (const v of members) seeds.add(v);
    });
  } else {
    const { comps } = components((v) => !goal[v]);
    comps.forEach((members) => {
      const loops = members.length > 1 || out[members[0]].some(([, w]) => w === members[0]);
      if (loops) for (const v of members) seeds.add(v);
    });
    states.forEach((_, v) => { if (!goal[v] && out[v].length === 0) seeds.add(v); });
  }
  // Every state that can reach a seed without passing through to.
  const doomed = new Set(seeds);
  const queue = [...seeds];
  while (queue.length) {
    const v = queue.shift();
    for (const u of reverse[v]) if (!goal[u] && !doomed.has(u)) { doomed.add(u); queue.push(u); }
  }
  const bad = starts.findIndex((isStart, i) => isStart && doomed.has(i));
  if (bad === -1) return;
  // The way from the bad state into the trap, staying away from to.
  const via = new Map([[bad, null]]);
  const walk = [bad];
  let trapped = seeds.has(bad) ? bad : -1;
  for (let at = 0; at < walk.length && trapped === -1; at += 1) {
    for (const [label, w] of out[walk[at]]) {
      if (goal[w] || via.has(w)) continue;
      via.set(w, [walk[at], label]);
      walk.push(w);
      if (seeds.has(w)) { trapped = w; break; }
    }
  }
  const tail = [];
  for (let at = trapped; via.get(at); at = via.get(at)[0]) tail.unshift(via.get(at)[1]);
  entry.ok = false;
  entry.message = 'from ' + say(states[bad]) + ' the run can stay away from to forever. It gets stuck at ' + say(states[trapped]);
  entry.labels = [...pathTo(bad), ...tail];
  entry.at = trapped;
}
for (const property of model.liveness ?? []) checkLiveness(property);

const level = exhaustive ? 'exhaustive' : 'bounded';
const deepest = depths.reduce((most, depth) => Math.max(most, depth), 0);
const describe = (name, entry) => {
  if (!entry.ok) {
    const trace = entry.labels?.length ? ' Steps: ' + entry.labels.join(', ') + '.' : '';
    const more = entry.more ? ' (and ' + entry.more + ' more)' : '';
    return entry.message + more + '.' + trace;
  }
  if (name.startsWith('inv:')) return entry.count + ' states checked, ' + level;
  if (name.startsWith('guard:')) {
    const style = refusalOf(model.actions.find((action) => 'guard:' + action.name === name));
    const how = style === 'throw' ? ', every refusal an error' : style === 'unchanged' ? ', every refusal the state back as it was' : '';
    return entry.count + ' enabled and refused cases agree with the implementation' + how + ', ' + level;
  }
  if (name.startsWith('post:')) return entry.count + ' transitions checked, ' + level;
  if (name.startsWith('values:') || name.startsWith('pinned:')) return entry.note ?? 'ok';
  if (name === 'pure') return 'no apply changed its input';
  if (name === 'deadlock') return 'every state has a step or is a stopping point, ' + level;
  if (name === 'coverage') return exhaustive ? 'every step was possible somewhere, ' + fired.size + ' of ' + model.actions.length : fired.size + ' of ' + model.actions.length + ' steps reached so far. Not decided on a bounded search';
  if (name.startsWith('live:')) return 'holds from ' + entry.count + ' states under ' + ((model.liveness.find((p) => 'live:' + p.name === name).fairness ?? 'strong')) + ' fairness, exhaustive';
  return 'ok';
};
// pinned asks about a sample of values, so its level is sampled in a search that is exhaustive, and bounded in one that is not.
const levelOf = (name) => (name.startsWith('live:') ? level : !exhaustive ? 'bounded' : name.startsWith('pinned:') ? 'sampled' : level);
const checks = [...results].map(([name, entry]) => ({ name, ok: entry.ok, level: levelOf(name), detail: describe(name, entry) }));

// Every opt-out is printed with its reason, next to the assumptions, so a reader sees what the model chose not to be asked.
const optOuts = [];
if (model.pinned !== undefined) optOuts.push('the model is not asked which fields its steps pin: ' + model.pinned);
for (const action of model.actions) {
  if (action.pinned !== undefined) optOuts.push(action.name + ' is not asked which fields it pins: ' + action.pinned);
  if (action.leavesOut !== undefined) optOuts.push(action.name + ' is not tried with every kind of value: ' + action.leavesOut);
  for (const [field, why] of Object.entries(action.free ?? {})) optOuts.push(action.name + ' may set ' + field + ' to anything the invariants allow: ' + why);
  if (action.refuses === false) optOuts.push(action.name + ' is not checked for refusing what pre forbids');
}
const assumptions = [...(model.assumptions ?? []), ...optOuts];

// Which limit ended the search, in words. The first sentence of a bounded search always starts with "The exploration stopped".
const stoppedText = [];
if (stoppedBy.has('states') || stoppedBy.has('depth')) stoppedText.push('The exploration stopped at ' + (Number.isFinite(MAX_DEPTH) ? MAX_STATES + ' states or depth ' + MAX_DEPTH : MAX_STATES + ' states') + '.');
if (stoppedBy.has('off-model')) stoppedText.push((stoppedText.length ? 'It also stopped' : 'The exploration stopped') + ' after following ' + MAX_OFF_MODEL + ' states that exist only because the code accepted a step the model forbids (MAX_OFF_MODEL).');

if (process.argv.includes('--json')) {
  console.log(JSON.stringify({ model: model.name, engine: ENGINE_VERSION, exhaustive, stoppedBy: [...stoppedBy], states: states.length, transitions, depth: deepest, assumptions, checks }, null, 2));
} else {
  console.log('Model ' + model.name + '. ' + states.length + ' states, ' + transitions + ' transitions, deepest path ' + deepest + '.');
  console.log(exhaustive
    ? 'Exhaustive. Every reachable state was visited, so a pass is a proof for this model and these bounds.'
    : 'BOUNDED. ' + stoppedText.join(' ') + ' A pass means nothing was found in what was visited, not a proof.');
  for (const line of assumptions) console.log('  assumes ' + line);
  for (const check of checks) console.log((check.ok ? 'pass' : 'FAIL') + '  ' + check.name + '. ' + check.detail);
}
process.exitCode = checks.every((check) => check.ok) ? 0 : 1;
