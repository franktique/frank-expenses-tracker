import { NextResponse } from 'next/server';

export type FieldErrorCode =
  | 'REQUIRED'
  | 'INVALID_FORMAT'
  | 'TOO_MANY'
  | 'NOT_ALLOWED';

export interface FieldIssue {
  path: string;
  code: FieldErrorCode;
  message: string;
}

const FIELD_MESSAGES: Record<FieldErrorCode, string> = {
  REQUIRED: 'Este parámetro es obligatorio',
  INVALID_FORMAT: 'El valor no es válido',
  TOO_MANY: 'Se permiten 240 periodos como máximo',
  NOT_ALLOWED: 'Este parámetro no corresponde a la consulta',
};

export function fieldIssue(
  path: string,
  code: FieldErrorCode,
  message: string = FIELD_MESSAGES[code]
): FieldIssue {
  return { path, code, message };
}

export function validationError(fields: FieldIssue[]): NextResponse {
  return NextResponse.json(
    {
      errorCode: 'VALIDATION_ERROR',
      message: 'Los parámetros de la consulta no son válidos',
      errorDetails: { fields },
    },
    { status: 400 }
  );
}

/** The original error goes to the server log, never to the response. */
export function internalError(error: unknown): NextResponse {
  console.error('Error loading weekday expenses:', error);
  return NextResponse.json(
    {
      errorCode: 'INTERNAL_ERROR',
      message: 'No se pudieron cargar los gastos',
      errorDetails: {},
    },
    { status: 500 }
  );
}
