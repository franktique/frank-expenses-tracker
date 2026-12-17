import { z } from 'zod';
import { validateScenarioInput } from '@/lib/business-projections/validate';

export type SplitMode = 'equal' | 'percentage';

export interface StreamCalendar {
  daysPerWeek: number;
  hoursPerDay: number;
}

export interface IncomeStream {
  name: string;
  percentage: number | null;
  calendar: StreamCalendar | null;
}

export interface WorkCalendar {
  weeksPerMonth: number;
  daysPerWeek: number;
  hoursPerDay: number;
}

/** What the API accepts and stores. */
export interface ScenarioInput {
  name: string;
  targetAmount: number;
  calendar: WorkCalendar;
  splitMode: SplitMode;
  streams: IncomeStream[];
}

export interface Scenario extends ScenarioInput {
  id: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

export interface ScenarioSummary {
  id: string;
  name: string;
  targetAmount: number;
  streamCount: number;
  revision: number;
  createdAt: string;
  updatedAt: string;
}

/** Rounded whole pesos; `null` means the amount cannot be derived. */
export interface PeriodAmounts {
  monthly: number | null;
  weekly: number | null;
  daily: number | null;
  hourly: number | null;
}

/** Derived, never stored. Percentages are expressed in percent (100 = 100 %). */
export interface Breakdown {
  totals: PeriodAmounts;
  streams: PeriodAmounts[];
  split: {
    complete: boolean;
    totalPercentage: number | null;
    gap: number | null;
  };
}

export const BUSINESS_PROJECTION_LIMITS = {
  TARGET_MAX: 1_000_000_000_000,
  STREAMS_MAX: 20,
  STREAMS_MIN: 1,
  SCENARIO_NAME_MAX: 100,
  STREAM_NAME_MAX: 60,
  COMPARE_MIN: 2,
  COMPARE_MAX: 4,
  PERCENT_TOLERANCE_HUNDREDTHS: 1,
  DEFAULT_CALENDAR: { weeksPerMonth: 4, daysPerWeek: 5, hoursPerDay: 8 },
} as const;

/** Inclusive limits of the calendar fields, in whole units. */
export const CALENDAR_RANGES = {
  weeksPerMonth: { min: 1, max: 5 },
  daysPerWeek: { min: 1, max: 7 },
  hoursPerDay: { min: 1, max: 24 },
} as const;

export type ValidationCode =
  | 'TARGET_REQUIRED'
  | 'TARGET_FORMAT'
  | 'TARGET_RANGE'
  | 'DECIMAL_FORMAT'
  | 'TOO_MANY_DECIMALS'
  | 'RANGE'
  | 'PERCENT_REQUIRED'
  | 'PERCENT_NOT_ALLOWED'
  | 'NAME_REQUIRED'
  | 'NAME_TOO_LONG'
  | 'STREAMS_MIN'
  | 'STREAMS_MAX'
  | 'SPLIT_INCOMPLETE';

export type WarningCode = 'DUPLICATE_STREAM_NAME' | 'ZERO_PERCENT_STREAM';

export type ApiErrorCode =
  | 'VALIDATION_ERROR'
  | 'SCENARIO_NOT_FOUND'
  | 'REVISION_CONFLICT'
  | 'TABLE_NOT_FOUND'
  | 'INTERNAL_ERROR';

/** Templates accept `{min}`, `{max}` and `{amount}` placeholders. */
export const BUSINESS_PROJECTION_MESSAGES: Record<
  ValidationCode | WarningCode | ApiErrorCode,
  string
> = {
  TARGET_REQUIRED: 'Ingresa la meta',
  TARGET_FORMAT: 'Escribe la meta en pesos, sin centavos (ej. 10.000.000)',
  TARGET_RANGE: 'La meta debe ser mayor que 0 y como máximo 1.000.000.000.000',
  DECIMAL_FORMAT: 'Escribe un número, por ejemplo 4,5',
  TOO_MANY_DECIMALS: 'Usa máximo dos decimales',
  RANGE: 'Debe estar entre {min} y {max}',
  PERCENT_REQUIRED: 'Ingresa el porcentaje',
  PERCENT_NOT_ALLOWED: 'Con reparto equitativo el porcentaje debe estar vacío',
  NAME_REQUIRED: 'Escribe un nombre',
  NAME_TOO_LONG: 'Máximo {max} caracteres',
  STREAMS_MIN: 'Agrega al menos un flujo',
  STREAMS_MAX: 'Máximo 20 flujos',
  SPLIT_INCOMPLETE: 'Reparto incompleto',
  DUPLICATE_STREAM_NAME: 'Ya hay otro flujo con este nombre',
  ZERO_PERCENT_STREAM: 'Este flujo tiene 0 %',
  VALIDATION_ERROR: 'Los datos del escenario no son válidos',
  SCENARIO_NOT_FOUND: 'El escenario no existe o fue eliminado',
  REVISION_CONFLICT: 'Este escenario cambió desde que lo abriste',
  TABLE_NOT_FOUND: 'Falta preparar la base de datos de proyecciones',
  INTERNAL_ERROR: 'Error interno del servidor',
};

export const API_ERROR_STATUS: Record<ApiErrorCode, number> = {
  VALIDATION_ERROR: 400,
  SCENARIO_NOT_FOUND: 404,
  REVISION_CONFLICT: 409,
  TABLE_NOT_FOUND: 503,
  INTERNAL_ERROR: 500,
};

const streamCalendarSchema = z
  .object({ daysPerWeek: z.number(), hoursPerDay: z.number() })
  .strict();

const streamSchema = z
  .object({
    name: z.string(),
    percentage: z.number().nullable(),
    calendar: streamCalendarSchema.nullable(),
  })
  .strict();

/**
 * Shape and types only come from Zod; every business rule is the shared
 * `validateDraft` rule set, so the server rejects exactly what the editor
 * blocks.
 */
export const ScenarioInputSchema = z
  .object({
    name: z.string(),
    targetAmount: z.number(),
    calendar: z
      .object({
        weeksPerMonth: z.number(),
        daysPerWeek: z.number(),
        hoursPerDay: z.number(),
      })
      .strict(),
    splitMode: z.enum(['equal', 'percentage']),
    streams: z.array(streamSchema),
  })
  .strict()
  .superRefine((input, ctx) => {
    for (const issue of validateScenarioInput(input)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: issue.path.split('.'),
        message: issue.message,
        params: { code: issue.code },
      });
    }
  });
