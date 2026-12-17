/**
 * @jest-environment node
 */
import { buildApiError, fieldIssuesToErrorDetails } from '../api-errors';

describe('buildApiError', () => {
  it('builds VALIDATION_ERROR', () => {
    const fields = [
      {
        path: 'streams.1.percentage',
        code: 'RANGE',
        message: 'Debe estar entre 0 y 100',
      },
    ];
    expect(buildApiError('VALIDATION_ERROR', { fields })).toEqual({
      status: 400,
      body: {
        errorCode: 'VALIDATION_ERROR',
        message: 'Los datos del escenario no son válidos',
        errorDetails: { fields },
      },
    });
  });

  it('builds SCENARIO_NOT_FOUND', () => {
    expect(buildApiError('SCENARIO_NOT_FOUND', { id: 'abc' })).toEqual({
      status: 404,
      body: {
        errorCode: 'SCENARIO_NOT_FOUND',
        message: 'El escenario no existe o fue eliminado',
        errorDetails: { id: 'abc' },
      },
    });
  });

  it('builds REVISION_CONFLICT', () => {
    expect(buildApiError('REVISION_CONFLICT', { currentRevision: 3 })).toEqual({
      status: 409,
      body: {
        errorCode: 'REVISION_CONFLICT',
        message: 'Este escenario cambió desde que lo abriste',
        errorDetails: { currentRevision: 3 },
      },
    });
  });

  it('builds TABLE_NOT_FOUND with the migration endpoint', () => {
    expect(buildApiError('TABLE_NOT_FOUND')).toEqual({
      status: 503,
      body: {
        errorCode: 'TABLE_NOT_FOUND',
        message: 'Falta preparar la base de datos de proyecciones',
        errorDetails: {
          migrationEndpoint: '/api/migrate-business-projections',
        },
      },
    });
  });

  it('builds INTERNAL_ERROR with empty details', () => {
    expect(buildApiError('INTERNAL_ERROR')).toEqual({
      status: 500,
      body: {
        errorCode: 'INTERNAL_ERROR',
        message: 'Error interno del servidor',
        errorDetails: {},
      },
    });
  });
});

describe('fieldIssuesToErrorDetails', () => {
  it('wraps issues under fields', () => {
    const issues = [
      { path: 'name', code: 'NAME_REQUIRED', message: 'Escribe un nombre' },
    ];
    expect(fieldIssuesToErrorDetails(issues)).toEqual({ fields: issues });
  });
});
