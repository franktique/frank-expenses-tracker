import { z } from 'zod';

// monthKey = year * 12 + month0 (enero = 0). No usar los esquemas 1–12 de
// types/funds.ts para meses.
export type MonthKey = number;

export type PlanSection = 'income' | 'expense' | 'saving';

export const PLAN_SECTIONS = ['income', 'expense', 'saving'] as const;

export const PAYMENT_TYPES = ['debit', 'credit'] as const;

export type PaymentType = (typeof PAYMENT_TYPES)[number];

/** 'split' muestra Débito y Crédito por mes; 'total' solo el total del mes. */
export type PaymentView = 'split' | 'total';

export const COLUMNAR_LIMITS = {
  PLAN_NAME_MAX: 80,
  NAME_MAX: 60,
  MAX_MONTHS: 120,
  MAX_AMOUNT: 999999999999,
  DECIMALS: 2,
  MAX_CHANGES_PER_BATCH: 24000,
  MAX_PASTE_ROWS: 200,
  MAX_PASTE_COLS: 120,
  UNDO_STEPS: 20,
  MAX_CREATE_ROWS: 200,
} as const;

export interface ColumnarPlanSummary {
  id: string;
  name: string;
  startMonthKey: MonthKey;
  monthCount: number;
  updatedAt: string;
}

export interface ColumnarViewState {
  collapsedSections?: PlanSection[];
  collapsedSubgroupIds?: string[];
  collapsedYears?: number[];
  compareWithActual?: boolean;
  paymentView?: PaymentView;
  /** Panel de saldos iniciales de ahorro desplegado; por defecto, plegado. */
  savingBalancesOpen?: boolean;
}

export interface ColumnarPlan extends ColumnarPlanSummary {
  initialBalance: string;
  viewState: ColumnarViewState;
  revision: number;
}

export interface ColumnarSubgroup {
  id: string;
  name: string;
  displayOrder: number;
}

export interface ColumnarRow {
  id: string;
  section: PlanSection;
  name: string;
  categoryId: string | null;
  /** section === 'expense' && categoryId === null */
  categoryDeleted: boolean;
  subgroupId: string | null;
  displayOrder: number;
  isHidden: boolean;
  /** Ahorrado antes del primer mes del plan; solo en filas de ahorro. */
  initialBalance?: string;
}

export interface ColumnarCell {
  rowId: string;
  monthKey: MonthKey;
  paymentType: PaymentType;
  amount: string;
}

export interface ColumnarPlanDetail {
  plan: ColumnarPlan;
  subgroups: ColumnarSubgroup[];
  rows: ColumnarRow[];
  cells: ColumnarCell[];
}

// ---------- Zod schemas (bodies de contracts/api.md) ----------

const signedAmountRegex = /^-?\d{1,12}(\.\d{1,2})?$/;

// El regex deja pasar "999999999999.99"; el tope numérico lo rechaza aquí en
// lugar de dejar que el CHECK de la BD devuelva un 500. El signo se acepta aquí
// porque el body no trae la sección: PUT /cells descarta los negativos en filas
// que no son de ahorro.
export const cellAmountSchema = z
  .string()
  .regex(signedAmountRegex, 'Monto inválido')
  .refine(
    (v) => Math.abs(Number(v)) <= COLUMNAR_LIMITS.MAX_AMOUNT,
    'Máximo 999.999.999.999'
  );
export const initialBalanceSchema = z
  .string()
  .regex(signedAmountRegex, 'Saldo inicial inválido')
  .refine(
    (v) => Math.abs(Number(v)) <= COLUMNAR_LIMITS.MAX_AMOUNT,
    'Máximo 999.999.999.999'
  );

const planNameSchema = z
  .string()
  .trim()
  .min(1, 'El nombre es obligatorio')
  .max(COLUMNAR_LIMITS.PLAN_NAME_MAX);
const itemNameSchema = z
  .string()
  .trim()
  .min(1, 'El nombre es obligatorio')
  .max(COLUMNAR_LIMITS.NAME_MAX);
const monthKeySchema = z.number().int();
const revisionSchema = z.number().int().min(0);
const uuid = z.string().uuid();

export const paymentTypeSchema = z.enum(PAYMENT_TYPES);

export const createPlanSchema = z.object({
  name: planNameSchema,
  startMonthKey: monthKeySchema,
  monthCount: z
    .union([z.literal(1), z.literal(12), z.literal(24), z.literal(36)])
    .default(12),
  initialBalance: initialBalanceSchema.optional(),
  copyStructureFromSimulationId: z.number().int().optional(),
  localStructure: z
    .object({
      categoryOrder: z.array(uuid).optional(),
      excludedCategoryIds: z.array(uuid).optional(),
    })
    .nullable()
    .optional(),
});

export const viewStateSchema = z.object({
  collapsedSections: z.array(z.enum(PLAN_SECTIONS)).optional(),
  collapsedSubgroupIds: z.array(uuid).optional(),
  collapsedYears: z.array(z.number().int()).optional(),
  compareWithActual: z.boolean().optional(),
  paymentView: z.enum(['split', 'total']).optional(),
  savingBalancesOpen: z.boolean().optional(),
});

export const patchPlanSchema = z.union([
  z.object({ viewState: viewStateSchema }).strict(),
  z.object({
    baseRevision: revisionSchema,
    name: planNameSchema.optional(),
    initialBalance: initialBalanceSchema.optional(),
    viewState: viewStateSchema.optional(),
  }),
]);

export const duplicatePlanSchema = z.object({
  name: planNameSchema.optional(),
});

export const monthsOpSchema = z.discriminatedUnion('op', [
  z.object({
    baseRevision: revisionSchema,
    op: z.enum(['append', 'prepend', 'appendYear']),
  }),
  z.object({
    baseRevision: revisionSchema,
    op: z.literal('duplicateToNext'),
    sourceMonthKey: monthKeySchema,
  }),
]);

export const deleteMonthQuerySchema = z.object({
  position: z.enum(['first', 'last']),
  baseRevision: z.coerce.number().int().min(0),
});

export const createRowSchema = z.discriminatedUnion('section', [
  z.object({
    baseRevision: revisionSchema,
    section: z.literal('income'),
    name: itemNameSchema,
  }),
  z.object({
    baseRevision: revisionSchema,
    section: z.literal('saving'),
    name: itemNameSchema,
  }),
  z.object({
    baseRevision: revisionSchema,
    section: z.literal('expense'),
    categoryId: uuid,
    subgroupId: uuid.nullable().optional(),
  }),
]);

export const patchRowSchema = z.object({
  baseRevision: revisionSchema,
  name: itemNameSchema.optional(),
  isHidden: z.boolean().optional(),
  initialBalance: initialBalanceSchema.optional(),
  subgroupId: uuid.nullable().optional(),
});

export const reorderRowsSchema = z.object({
  baseRevision: revisionSchema,
  items: z
    .array(
      z.object({
        rowId: uuid,
        displayOrder: z.number().int(),
        subgroupId: uuid.nullable(),
      })
    )
    .min(1),
});

export const createSubgroupSchema = z.object({
  baseRevision: revisionSchema,
  name: itemNameSchema,
});

export const patchSubgroupSchema = z.object({
  baseRevision: revisionSchema,
  name: itemNameSchema.optional(),
  displayOrder: z.number().int().optional(),
});

export const baseRevisionQuerySchema = z.object({
  baseRevision: z.coerce.number().int().min(0),
});

export const cellChangeSchema = z.object({
  rowId: uuid,
  monthKey: monthKeySchema,
  paymentType: paymentTypeSchema.default('debit'),
  amount: cellAmountSchema,
});

export const createRowsItemSchema = z.discriminatedUnion('section', [
  z.object({
    id: uuid,
    section: z.literal('income'),
    name: itemNameSchema,
  }),
  z.object({
    id: uuid,
    section: z.literal('saving'),
    name: itemNameSchema,
  }),
  z.object({
    id: uuid,
    section: z.literal('expense'),
    categoryId: uuid,
  }),
]);

export const putCellsSchema = z.object({
  baseRevision: revisionSchema,
  changes: z
    .array(cellChangeSchema)
    .min(1)
    .max(COLUMNAR_LIMITS.MAX_CHANGES_PER_BATCH),
  createRows: z
    .array(createRowsItemSchema)
    .max(COLUMNAR_LIMITS.MAX_CREATE_ROWS)
    .optional(),
});

export const preloadSourceQuerySchema = z.object({
  type: z.enum(['simulation', 'period', 'period_actuals']),
  sourceId: z.string().min(1),
});

export type CreatePlanInput = z.infer<typeof createPlanSchema>;
export type PutCellsInput = z.infer<typeof putCellsSchema>;
