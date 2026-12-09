/** Tipos de la conciliación de extractos. Montos en pesos (COP). */

export type Banco = 'nu' | 'falabella' | 'davivienda';

export const BANCO_LABELS: Record<Banco, string> = {
  nu: 'Nu',
  falabella: 'Banco Falabella',
  davivienda: 'Davivienda',
};

export type LineaTipo = 'compra' | 'avance' | 'cargo' | 'mora' | 'pago';

export type CargoTipo =
  | 'interes'
  | 'interes_mora'
  | 'saldo_mora'
  | 'cuota_manejo'
  | 'seguro'
  | 'otro';

/** Una línea del extracto tal como la cobra el banco. */
export interface LineaExtracto {
  /** Estable entre recargas del mismo extracto. */
  key: string;
  tipo: LineaTipo;
  cargo?: CargoTipo;
  /** YYYY-MM-DD. */
  fecha: string;
  descripcion: string;
  /** Valor total de la compra (o del pago / cargo). */
  valor: number;
  cuota: number | null;
  cuotas: number | null;
  /** Capital que se cobra este mes (0 si ya se pagó por adelantado). */
  capital: number;
  /** Interés que se cobra este mes EN esta línea. */
  interes: number;
  /** Interés informado por el banco pero cobrado en otra línea. */
  interesInformado?: number;
  /** Comisión por cambio de moneda cobrada este mes. */
  comision: number;
  saldo: number;
  /** Tasa como la imprime el banco: M.V. en Nu, E.A. en los demás. */
  tasa: number | null;
  /** Abonada antes del corte: no suma al pago del mes. */
  prepagada?: boolean;
}

/** Comparación de una suma de líneas contra el total impreso. */
export interface ControlSuma {
  nombre: string;
  calculado: number;
  impreso: number;
  cuadra: boolean;
}

export interface SeccionAjena {
  tipo: 'credito' | 'ahorros';
  etiqueta: string;
  valor: number | null;
  vence: string | null;
}

export interface ExtractoLeido {
  banco: Banco;
  titular: string;
  ultimos4: string;
  /** Todos los números impresos (física, virtual). */
  numeros: string[];
  desde: string;
  corte: string;
  /** null cuando el banco imprime INMEDIATO. */
  vence: string | null;
  pagoMinimo: number;
  pagoTotal: number;
  estado: string | null;
  lineas: LineaExtracto[];
  controles: ControlSuma[];
  seccionesAjenas: SeccionAjena[];
}

export interface ExtractoGuardado extends ExtractoLeido {
  id: string;
  creditCardId: string | null;
  /** Tarjetas de la app que son esta misma (física y virtual). */
  tarjetaIds: string[];
  categoriaPagoId: string | null;
  mesPago: number;
  anioPago: number;
}

export interface GastoRegistrado {
  id: string;
  fecha: string;
  descripcion: string;
  tienda: string | null;
  monto: number;
  metodo: string;
  creditCardId: string | null;
  categoriaId: string;
  categoria: string;
  periodo: string;
  pendiente: boolean;
}

export type Veredicto =
  | 'cuadra'
  | 'tarjeta_equivocada'
  | 'monto_distinto'
  | 'no_registrado'
  | 'sospechoso'
  | 'cargo_banco'
  | 'sin_historial'
  | 'pago';

export type AlertaTipo =
  | 'doble_cobro'
  | 'comercio_sin_nombre'
  | 'interes_alto'
  | 'cuota_desfasada'
  | 'diferida'
  | 'mora'
  | 'saldo_mora'
  | 'avance'
  | 'pago_sin_registrar';

export interface Alerta {
  tipo: AlertaTipo;
  texto: string;
  /** Hace que una línea sin respaldo pase a "sospechoso". */
  grave: boolean;
}

export type DecisionTipo = 'correcto' | 'reclamar';
/** Las dos últimas son de una pareja cobro y gasto, no cierran el cobro. */
export type DecisionGuardada = DecisionTipo | 'es_este' | 'no_es_este';

export interface LineaConciliada {
  extractoId: string;
  linea: LineaExtracto;
  veredicto: Veredicto;
  /** Lo que esta línea pone en el pago del mes. */
  aPagar: number;
  gastos: GastoRegistrado[];
  /** Un gasto libre del mismo valor que podría ser este cobro. */
  candidato: GastoRegistrado | null;
  /** El gasto coincide en valor y fecha, pero el nombre es otro. */
  soloPorValor: boolean;
  alertas: Alerta[];
  decision: DecisionTipo | null;
}

export type SobranteTipo = 'no_cobrado' | 'duplicado_app';

/** Gasto registrado en una tarjeta que ningún extracto cobra. */
export interface GastoSobrante {
  extractoId: string;
  gasto: GastoRegistrado;
  tipo: SobranteTipo;
  /** El otro gasto igual, que sí cobran. */
  gemelo: GastoRegistrado | null;
  key: string;
  decision: DecisionTipo | null;
}

export interface ResultadoConciliacion {
  lineas: LineaConciliada[];
  sobrantes: GastoSobrante[];
}

export interface PresupuestoTarjeta {
  esperado: number;
  pagado: number;
}

export interface TarjetaApp {
  id: string;
  banco: string;
  ultimos4: string;
  activa: boolean;
}

/** Lo que entrega GET /api/conciliacion. */
export interface RespuestaConciliacion {
  periodo: { id: string; nombre: string; mes: number; anio: number } | null;
  extractos: ExtractoGuardado[];
  resultado: ResultadoConciliacion;
  tarjetas: TarjetaApp[];
  /** Por categoría de pago, en este período. */
  presupuestos: Record<string, PresupuestoTarjeta>;
  /** `${extractoId}#${key}` -> categoría probable del gasto. */
  sugerencias: Record<string, string>;
  /** Otros meses de pago que ya tienen extractos. */
  otrosMeses: { mes: number; anio: number; cantidad: number }[];
}
