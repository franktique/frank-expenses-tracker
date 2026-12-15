import type {
  Breakdown,
  Scenario,
  ScenarioInput,
  ScenarioSummary,
} from '@/types/business-projections';
import type { FieldIssue } from './api-errors';
import type { Comparison } from './compare';

const BASE = '/api/business-projections';

export type ApiOutcome<T> =
  | { kind: 'ok'; data: T }
  | { kind: 'conflict'; currentRevision: number }
  | { kind: 'notFound'; missingIds?: string[] }
  | { kind: 'unauthorized' }
  | { kind: 'validation'; fields: FieldIssue[] }
  | { kind: 'migrationNeeded' }
  | { kind: 'error'; message: string };

export type ScenarioWithBreakdown = Scenario & { breakdown: Breakdown };

export interface RenamedScenario {
  id: string;
  name: string;
  revision: number;
  updatedAt: string;
}

const GENERIC_ERROR = 'Error interno del servidor';

async function request<T>(
  url: string,
  init: { method?: string; body?: unknown } = {}
): Promise<ApiOutcome<T>> {
  let response: Response;
  try {
    response = await fetch(url, {
      method: init.method ?? 'GET',
      headers:
        init.body === undefined
          ? undefined
          : { 'Content-Type': 'application/json' },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    return { kind: 'error', message: 'No se pudo conectar con el servidor' };
  }

  if (response.status === 401) {
    return { kind: 'unauthorized' };
  }

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (response.ok) {
    return { kind: 'ok', data: payload as T };
  }

  const error = (payload ?? {}) as {
    errorCode?: string;
    message?: string;
    errorDetails?: {
      currentRevision?: number;
      missingIds?: string[];
      fields?: FieldIssue[];
    };
  };
  const details = error.errorDetails ?? {};
  switch (error.errorCode) {
    case 'REVISION_CONFLICT':
      return {
        kind: 'conflict',
        currentRevision: details.currentRevision as number,
      };
    case 'SCENARIO_NOT_FOUND':
      return { kind: 'notFound', missingIds: details.missingIds };
    case 'VALIDATION_ERROR':
      return { kind: 'validation', fields: details.fields ?? [] };
    case 'TABLE_NOT_FOUND':
      return { kind: 'migrationNeeded' };
    default:
      return { kind: 'error', message: error.message ?? GENERIC_ERROR };
  }
}

const scenarioUrl = (id: string) => `${BASE}/${encodeURIComponent(id)}`;

export function listScenarios() {
  return request<{ scenarios: ScenarioSummary[] }>(BASE);
}

export function getScenario(id: string) {
  return request<ScenarioWithBreakdown>(scenarioUrl(id));
}

export function createScenario(input: ScenarioInput) {
  return request<ScenarioWithBreakdown>(BASE, { method: 'POST', body: input });
}

export function saveScenario(
  id: string,
  expectedRevision: number,
  input: ScenarioInput
) {
  return request<ScenarioWithBreakdown>(scenarioUrl(id), {
    method: 'PUT',
    body: { ...input, expectedRevision },
  });
}

export function renameScenario(
  id: string,
  expectedRevision: number,
  name: string
) {
  return request<RenamedScenario>(scenarioUrl(id), {
    method: 'PATCH',
    body: { name, expectedRevision },
  });
}

export function deleteScenario(id: string) {
  return request<{ deletedId: string }>(scenarioUrl(id), {
    method: 'DELETE',
  });
}

export function duplicateScenario(id: string) {
  return request<ScenarioWithBreakdown>(`${scenarioUrl(id)}/duplicate`, {
    method: 'POST',
  });
}

export function compareScenarios(ids: string[], referenceId?: string) {
  const query = new URLSearchParams({ ids: ids.join(',') });
  if (referenceId) {
    query.set('ref', referenceId);
  }
  return request<Comparison>(`${BASE}/compare?${query.toString()}`);
}
