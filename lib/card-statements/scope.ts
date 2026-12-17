import type { ReconciliationResponse } from '@/types/card-statements';

/**
 * La conciliación de un solo extracto: sus cobros con el gasto que les
 * corresponde, los gastos registrados que ese extracto no cobra y lo que ya
 * se decidió sobre ellos. Con un id desconocido queda vacía.
 */
export function scopeToStatement(
  data: ReconciliationResponse,
  statementId: string
): ReconciliationResponse {
  const prefix = `${statementId}#`;
  const ofStatement = <T>(entries: Record<string, T>): Record<string, T> =>
    Object.fromEntries(
      Object.entries(entries).filter(([key]) => key.startsWith(prefix))
    );
  return {
    ...data,
    statements: data.statements.filter((e) => e.id === statementId),
    result: {
      lines: data.result.lines.filter((l) => l.statementId === statementId),
      leftovers: data.result.leftovers.filter(
        (s) => s.statementId === statementId
      ),
    },
    suggestions: ofStatement(data.suggestions),
    fixes: ofStatement(data.fixes),
  };
}
