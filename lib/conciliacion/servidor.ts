import { sql } from '@/lib/db';
import type { PeriodRow } from '@/lib/period-resolver';
import type {
  DecisionGuardada,
  ExtractoGuardado,
  ExtractoLeido,
  GastoRegistrado,
  PresupuestoTarjeta,
  RespuestaConciliacion,
  TarjetaApp,
} from '@/types/conciliacion';
import { conciliar } from './conciliar';
import { mesDePago, sumarDias } from './formato';
import { similitud } from './similitud';
import { categoriaDePago, tarjetasDe } from './vinculos';

const DIAS_MARGEN = 15;

async function leerTarjetas(): Promise<TarjetaApp[]> {
  const filas = await sql`
    SELECT id, bank_name, last_four_digits, is_active
    FROM credit_cards ORDER BY bank_name, last_four_digits
  `;
  return filas.map((f: any) => ({
    id: f.id,
    banco: f.bank_name,
    ultimos4: f.last_four_digits,
    activa: f.is_active,
  }));
}

function aExtracto(fila: any, tarjetas: TarjetaApp[]): ExtractoGuardado {
  const datos = fila.datos as ExtractoLeido;
  const mismas = tarjetasDe(datos, tarjetas).map((t) => t.id);
  const elegida: string | null = fila.credit_card_id ?? mismas[0] ?? null;
  return {
    ...datos,
    id: fila.id,
    creditCardId: elegida,
    // Si el dueño eligió otra tarjeta, su elección manda.
    tarjetaIds: elegida && !mismas.includes(elegida) ? [elegida] : mismas,
    categoriaPagoId: fila.categoria_pago_id,
    mesPago: fila.mes_pago,
    anioPago: fila.anio_pago,
  };
}

/** Guarda o reemplaza el extracto de esa tarjeta y ese corte. */
export async function guardarExtracto(
  leido: ExtractoLeido
): Promise<{ id: string; reemplazo: boolean; mes: number; anio: number }> {
  const { mes, anio } = mesDePago(leido.vence, leido.corte);
  const tarjeta = tarjetasDe(leido, await leerTarjetas())[0]?.id ?? null;

  // La categoría elegida el mes pasado para esta tarjeta vale más que adivinar.
  const [previo] = await sql`
    SELECT categoria_pago_id, credit_card_id FROM conciliacion_extractos
    WHERE banco = ${leido.banco} AND ultimos4 = ${leido.ultimos4}
      AND categoria_pago_id IS NOT NULL
    ORDER BY corte DESC LIMIT 1
  `;
  const categorias = await sql`SELECT id, name FROM categories`;
  const categoria =
    previo?.categoria_pago_id ?? categoriaDePago(leido, categorias as any);

  const [existente] = await sql`
    SELECT id FROM conciliacion_extractos
    WHERE banco = ${leido.banco} AND ultimos4 = ${leido.ultimos4}
      AND corte = ${leido.corte}
  `;
  const datos = JSON.stringify(leido);
  const [fila] = await sql`
    INSERT INTO conciliacion_extractos
      (banco, ultimos4, corte, mes_pago, anio_pago, credit_card_id, categoria_pago_id, datos)
    VALUES
      (${leido.banco}, ${leido.ultimos4}, ${leido.corte}, ${mes}, ${anio},
       ${previo?.credit_card_id ?? tarjeta}, ${categoria}, ${datos}::jsonb)
    ON CONFLICT (banco, ultimos4, corte) DO UPDATE SET
      datos = EXCLUDED.datos,
      mes_pago = EXCLUDED.mes_pago,
      anio_pago = EXCLUDED.anio_pago,
      credit_card_id = COALESCE(conciliacion_extractos.credit_card_id, EXCLUDED.credit_card_id),
      categoria_pago_id = COALESCE(conciliacion_extractos.categoria_pago_id, EXCLUDED.categoria_pago_id),
      updated_at = NOW()
    RETURNING id
  `;
  return { id: fila.id, reemplazo: Boolean(existente), mes, anio };
}

export async function cargarConciliacion(
  periodo: PeriodRow | null
): Promise<RespuestaConciliacion> {
  const tarjetas = await leerTarjetas();
  const meses = await sql`
    SELECT mes_pago, anio_pago, COUNT(*)::int AS cantidad
    FROM conciliacion_extractos
    GROUP BY mes_pago, anio_pago ORDER BY anio_pago DESC, mes_pago DESC
  `;
  const mes = periodo ? Number(periodo.month) : -1;
  const anio = periodo ? Number(periodo.year) : -1;
  const otrosMeses = meses
    .map((m: any) => ({
      mes: m.mes_pago,
      anio: m.anio_pago,
      cantidad: m.cantidad,
    }))
    .filter((m: any) => m.mes !== mes || m.anio !== anio);

  const filas = await sql`
    SELECT id, credit_card_id, categoria_pago_id, mes_pago, anio_pago, datos
    FROM conciliacion_extractos
    WHERE mes_pago = ${mes} AND anio_pago = ${anio}
    ORDER BY banco, ultimos4
  `;
  const extractos: ExtractoGuardado[] = filas.map((f: any) =>
    aExtracto(f, tarjetas)
  );
  const base: RespuestaConciliacion = {
    periodo: periodo
      ? { id: periodo.id, nombre: periodo.name, mes, anio }
      : null,
    extractos,
    resultado: { lineas: [], sobrantes: [] },
    tarjetas,
    presupuestos: {},
    sugerencias: {},
    otrosMeses,
  };
  if (!periodo || !extractos.length) return base;

  const fechas = extractos.flatMap((e) => [
    e.desde,
    ...e.lineas.map((l) => l.fecha),
  ]);
  const desde = sumarDias(
    fechas.reduce((a, b) => (a < b ? a : b)),
    -DIAS_MARGEN
  );
  const corte = extractos.reduce((m, e) => (e.corte > m ? e.corte : m), '');
  const gastos = await leerGastos(desde, sumarDias(corte, 45));

  // Un gasto viejo suelto no cuenta: la historia empieza en el primer mes de
  // uso de verdad, con tres o más gastos a crédito.
  const [historia] = await sql`
    SELECT to_char(COALESCE(
      (SELECT MIN(primera) FROM (
        SELECT MIN(date) AS primera FROM expenses
        WHERE payment_method = 'credit'
        GROUP BY date_trunc('month', date) HAVING COUNT(*) >= 3
      ) meses),
      (SELECT MIN(date) FROM expenses WHERE payment_method = 'credit')
    ), 'YYYY-MM-DD') AS desde
  `;

  const ids = extractos.map((e) => e.id);
  const decisiones = await sql`
    SELECT d.extracto_id, d.linea_key, d.decision, x.banco, x.ultimos4
    FROM conciliacion_decisiones d
    JOIN conciliacion_extractos x ON x.id = d.extracto_id
  `;
  const vigentes = decisiones.flatMap((d: any) => {
    const fila = (extractoId: string) => ({
      extractoId,
      key: d.linea_key as string,
      decision: d.decision as DecisionGuardada,
    });
    if (ids.includes(d.extracto_id)) return [fila(d.extracto_id)];
    // Una compra a cuotas dada por buena no se vuelve a preguntar cada mes.
    if (d.decision !== 'correcto') return [];
    return extractos
      .filter(
        (e) =>
          e.banco === d.banco &&
          e.ultimos4 === d.ultimos4 &&
          e.lineas.some((l) => l.key === d.linea_key && (l.cuota ?? 1) > 1)
      )
      .map((e) => fila(e.id));
  });

  const resultado = conciliar({
    extractos,
    gastos,
    historialDesde: historia?.desde ?? null,
    decisiones: vigentes,
  });

  return {
    ...base,
    resultado,
    presupuestos: await leerPresupuestos(periodo.id, extractos),
    sugerencias: sugerir(resultado.lineas, gastos, extractos),
  };
}

async function leerGastos(
  desde: string,
  hasta: string
): Promise<GastoRegistrado[]> {
  const filas = await sql`
    SELECT e.id, to_char(e.date, 'YYYY-MM-DD') AS fecha, e.description,
      e.store_name, e.amount, e.payment_method, e.credit_card_id,
      e.category_id, e.pending, c.name AS categoria, p.name AS periodo
    FROM expenses e
    JOIN categories c ON c.id = e.category_id
    JOIN periods p ON p.id = e.period_id
    WHERE e.date BETWEEN ${desde} AND ${hasta}
  `;
  return filas.map((f: any) => ({
    id: f.id,
    fecha: f.fecha,
    descripcion: f.description,
    tienda: f.store_name,
    monto: Number(f.amount),
    metodo: f.payment_method,
    creditCardId: f.credit_card_id,
    categoriaId: f.category_id,
    categoria: f.categoria,
    periodo: f.periodo,
    pendiente: Boolean(f.pending),
  }));
}

async function leerPresupuestos(
  periodoId: string,
  extractos: ExtractoGuardado[]
): Promise<Record<string, PresupuestoTarjeta>> {
  const salida: Record<string, PresupuestoTarjeta> = {};
  const categorias = new Set(
    extractos.map((e) => e.categoriaPagoId).filter((x): x is string => !!x)
  );
  for (const id of Array.from(categorias)) {
    const [b] = await sql`
      SELECT COALESCE(SUM(expected_amount), 0) AS total FROM budgets
      WHERE period_id = ${periodoId} AND category_id = ${id}
    `;
    const [g] = await sql`
      SELECT COALESCE(SUM(amount), 0) AS total FROM expenses
      WHERE period_id = ${periodoId} AND category_id = ${id}
    `;
    salida[id] = { esperado: Number(b.total), pagado: Number(g.total) };
  }
  return salida;
}

/** Categoría que más se usó antes en un comercio parecido. */
function sugerir(
  lineas: RespuestaConciliacion['resultado']['lineas'],
  gastos: GastoRegistrado[],
  extractos: ExtractoGuardado[]
): Record<string, string> {
  const dePago = new Set(extractos.map((e) => e.categoriaPagoId));
  const salida: Record<string, string> = {};
  for (const l of lineas) {
    if (
      l.gastos.length ||
      (l.linea.tipo !== 'compra' && l.linea.tipo !== 'avance')
    )
      continue;
    const votos = new Map<string, number>();
    for (const g of gastos) {
      if (dePago.has(g.categoriaId)) continue;
      const s = similitud(
        l.linea.descripcion,
        `${g.descripcion} ${g.tienda ?? ''}`
      );
      if (s >= 0.5)
        votos.set(g.categoriaId, (votos.get(g.categoriaId) ?? 0) + s);
    }
    const [mejor] = Array.from(votos).sort((a, b) => b[1] - a[1]);
    if (mejor) salida[`${l.extractoId}#${l.linea.key}`] = mejor[0];
  }
  return salida;
}
