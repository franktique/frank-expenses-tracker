/**
 * Abre la app con una base de datos local de prueba, sin .env.local.
 *
 *   pnpm dev:local [/ruta/a/extractos] [--limpio] [--puerto 3000] [--solo-base]
 *
 * Con una carpeta de extractos, crea sus tarjetas y gastos inventados con
 * errores a propósito (--limpio: sin errores). Todo vive en memoria: se
 * borra al cerrar. Clave de entrada: 123.
 */
import { PGlite } from '@electric-sql/pglite';
import { spawn } from 'child_process';
import { readFileSync } from 'fs';
import { createServer } from 'http';
import { join } from 'path';
import { BANCO_LABELS } from '../../types/conciliacion';
import {
  escenarioConErrores,
  escenarioLimpio,
  NOMBRES_CATEGORIAS,
} from './escenario';
import { leerCarpeta } from './leer-carpeta';

const args = process.argv.slice(2);
const opcion = (n: string) => args.includes(n);
const puerto = args.includes('--puerto')
  ? args[args.indexOf('--puerto') + 1]
  : '3000';
const dir = args.find(
  (a, i) => !a.startsWith('--') && args[i - 1] !== '--puerto'
);

// Neon espera texto y manda los parámetros como texto: sin conversión.
const tal = new Proxy(
  {},
  {
    get: (_t, k) =>
      /^\d+$/.test(String(k))
        ? (v: unknown) =>
            typeof v === 'boolean'
              ? v
                ? 't'
                : 'f'
              : typeof v === 'object' && v !== null
                ? JSON.stringify(v)
                : String(v)
        : undefined,
    has: () => true,
  }
);

async function sembrar(db: PGlite) {
  await db.exec(readFileSync(join(__dirname, 'base-local.sql'), 'utf8'));
  const id = async (q: string, p: unknown[]) =>
    ((await db.query(q, p)).rows[0] as { id: string }).id;
  const meses = [
    'Enero',
    'Febrero',
    'Marzo',
    'Abril',
    'Mayo',
    'Junio',
    'Julio',
    'Agosto',
    'Septiembre',
    'Octubre',
    'Noviembre',
    'Diciembre',
  ];
  const extractosDe = dir ? await leerCarpeta(dir) : [];
  const abierto = extractosDe[0] ?? { mesPago: 11, anioPago: 2026 };
  const periodos = new Map<string, string>();
  const anios = new Set([
    abierto.anioPago,
    ...extractosDe.flatMap((e) => e.lineas.map((l) => +l.fecha.slice(0, 4))),
  ]);
  for (const a of anios) {
    for (let m = 0; m < 12; m++) {
      periodos.set(
        `${a}-${String(m + 1).padStart(2, '0')}`,
        await id(
          'INSERT INTO periods (name, month, year, is_open) VALUES ($1,$2,$3,$4) RETURNING id',
          [
            `${meses[m]} ${a}`,
            m,
            a,
            m === abierto.mesPago && a === abierto.anioPago,
          ]
        )
      );
    }
  }
  const categorias = new Map<string, string>();
  for (const n of Array.from(new Set([...NOMBRES_CATEGORIAS, 'Arriendo']))) {
    categorias.set(
      n,
      await id('INSERT INTO categories (name) VALUES ($1) RETURNING id', [n])
    );
  }
  const tarjetas = new Map<string, string>();
  for (const [i, e] of extractosDe.entries()) {
    tarjetas.set(
      e.creditCardId!,
      await id(
        'INSERT INTO credit_cards (bank_name, franchise, last_four_digits, cutoff_day) VALUES ($1,$2,$3,$4) RETURNING id',
        [BANCO_LABELS[e.banco], 'mastercard', e.ultimos4, +e.corte.slice(8, 10)]
      )
    );
    const nombre = e.titular.split(/\s+/)[0];
    const cat = await id(
      'INSERT INTO categories (name) VALUES ($1) RETURNING id',
      [
        `Tarjeta ${BANCO_LABELS[e.banco].replace('Banco ', '')} ${nombre[0]}${nombre.slice(1).toLowerCase()}`,
      ]
    );
    // Un presupuesto redondo: unas quedan cortas y otras sobradas.
    const presupuesto =
      Math.round((e.pagoMinimo * (i % 2 ? 1.05 : 0.9)) / 50_000) * 50_000;
    await db.query(
      'INSERT INTO budgets (category_id, period_id, expected_amount) VALUES ($1,$2,$3)',
      [
        cat,
        periodos.get(`${e.anioPago}-${String(e.mesPago + 1).padStart(2, '0')}`),
        presupuesto,
      ]
    );
  }
  if (extractosDe.length) {
    const s = opcion('--limpio')
      ? escenarioLimpio(extractosDe)
      : escenarioConErrores(extractosDe);
    for (const g of s.gastos) {
      await db.query(
        'INSERT INTO expenses (category_id, period_id, date, payment_method, description, amount, credit_card_id) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [
          categorias.get(g.categoria),
          periodos.get(g.fecha.slice(0, 7)),
          g.fecha,
          g.metodo,
          g.descripcion,
          g.monto,
          g.creditCardId ? tarjetas.get(g.creditCardId) : null,
        ]
      );
    }
    console.log(
      `Base local: ${extractosDe.length} tarjetas, ${s.gastos.length} gastos, ${s.plantados.length} errores a propósito`
    );
  }
}

async function main() {
  const db = new PGlite();
  await sembrar(db);
  const consulta = (q: { query: string; params?: unknown[] }, tx: any = db) =>
    tx
      .query(q.query, q.params ?? [], {
        rowMode: 'array',
        parsers: tal,
        serializers: tal,
      })
      .then((r: any) => ({
        command: q.query.trim().split(/\s/)[0].toUpperCase(),
        rowCount: r.rows.length || r.affectedRows || 0,
        rowAsArray: true,
        fields: r.fields,
        rows: r.rows,
      }));
  const servidor = createServer((req, res) => {
    const partes: Buffer[] = [];
    req.on('data', (c) => partes.push(c));
    req.on('end', async () => {
      res.setHeader('content-type', 'application/json');
      try {
        const cuerpo = JSON.parse(Buffer.concat(partes).toString('utf8'));
        const salida = cuerpo.queries
          ? {
              results: await db.transaction(async (tx) => {
                const xs = [];
                for (const q of cuerpo.queries) xs.push(await consulta(q, tx));
                return xs;
              }),
            }
          : await consulta(cuerpo);
        res.end(JSON.stringify(salida));
      } catch (e: any) {
        res.statusCode = 400;
        res.end(
          JSON.stringify({
            message: e.message,
            code: e.code,
            severity: 'ERROR',
          })
        );
      }
    });
  });
  // Solo esta máquina.
  servidor.listen(opcion('--solo-base') ? 5599 : 0, '127.0.0.1', () => {
    const { port } = servidor.address() as { port: number };
    const endpoint = `http://127.0.0.1:${port}/sql`;
    console.log(`Base local en ${endpoint}`);
    if (opcion('--solo-base')) return;
    const app = spawn('npx', ['next', 'dev', '-H', '127.0.0.1', '-p', puerto], {
      stdio: 'inherit',
      env: {
        ...process.env,
        TZ: 'America/Bogota',
        NEON_LOCAL_ENDPOINT: endpoint,
        DATABASE_URL_NEW: 'postgresql://local:local@local.local/local',
        FRANK_PWD: process.env.FRANK_PWD ?? '123',
      },
    });
    const cerrar = () => {
      app.kill('SIGTERM');
      process.exit(0);
    };
    process.on('SIGINT', cerrar);
    process.on('SIGTERM', cerrar);
    app.on('exit', (c) => process.exit(c ?? 0));
  });
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
