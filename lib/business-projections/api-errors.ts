import { NextResponse } from 'next/server';
import {
  API_ERROR_STATUS,
  BUSINESS_PROJECTION_MESSAGES,
} from '@/types/business-projections';
import type { ApiErrorCode } from '@/types/business-projections';

export const MIGRATION_ENDPOINT = '/api/migrate-business-projections';

export interface FieldIssue {
  path: string;
  code: string;
  message: string;
}

export interface ApiErrorBody {
  errorCode: ApiErrorCode;
  message: string;
  errorDetails: Record<string, unknown>;
}

export function fieldIssuesToErrorDetails(issues: FieldIssue[]) {
  return { fields: issues };
}

export function buildApiError(
  errorCode: ApiErrorCode,
  errorDetails: Record<string, unknown> = {}
): { status: number; body: ApiErrorBody } {
  const details =
    errorCode === 'TABLE_NOT_FOUND'
      ? { migrationEndpoint: MIGRATION_ENDPOINT, ...errorDetails }
      : errorDetails;
  return {
    status: API_ERROR_STATUS[errorCode],
    body: {
      errorCode,
      message: BUSINESS_PROJECTION_MESSAGES[errorCode],
      errorDetails: details,
    },
  };
}

export function apiError(
  errorCode: ApiErrorCode,
  errorDetails: Record<string, unknown> = {}
): NextResponse<ApiErrorBody> {
  const { status, body } = buildApiError(errorCode, errorDetails);
  return NextResponse.json(body, { status });
}
