import { render, screen, within } from '@testing-library/react';
import { AuditSummary } from '../audit-summary';
import { auditSummary } from '@/lib/card-statements/audit';
import { reconcile } from '@/lib/card-statements/matching';
import {
  expense,
  line,
  statement,
} from '@/lib/card-statements/__tests__/factory';
import type { FixType, StoredDecision } from '@/types/card-statements';

const lines = [
  line({ description: 'Cobro A', amount: 10_000 }),
  line({ description: 'Cobro B', amount: 20_000 }),
  line({ description: 'Cobro C', amount: 30_000 }),
  line({ description: 'Cobro D', amount: 40_000 }),
  line({ description: 'Cobro E', amount: 50_000 }),
  line({ description: 'Pago recibido', amount: 100_000, type: 'payment' }),
];
const nu = statement(lines, { id: 's-nu' });

function chips(
  decisions: { key: string; decision: StoredDecision }[] = [],
  fixes: Record<string, FixType> = {}
) {
  const keys = Object.fromEntries(nu.lines.map((l) => [l.description, l.key]));
  const result = reconcile({
    statements: [nu],
    expenses: [
      expense({ description: 'Cobro A', amount: 10_000, creditCardId: 'c9' }),
      expense({ description: 'Cobro B', amount: 20_000, method: 'debit' }),
      expense({ description: 'Cobro C', amount: 25_000 }),
      expense({ description: 'Cobro E', amount: 50_000 }),
    ],
    historyStart: '2026-01-01',
    decisions: decisions.map((d) => ({
      statementId: 's-nu',
      key: keys[d.key],
      decision: d.decision,
    })),
  });
  render(<AuditSummary summary={auditSummary(result, fixes)} />);
  return within(screen.getByRole('list', { name: 'Resumen de la auditoría' }))
    .getAllByRole('listitem')
    .map((li) => li.textContent);
}

describe('AuditSummary', () => {
  it('counts one chip per verdict from the pending lines', () => {
    expect(chips()).toEqual([
      'Cuadran 1',
      'Tarjeta incorrecta 1',
      'Tipo de pago incorrecto 1',
      'Valor distinto 1',
      'Sin registrar 1',
      'Sospechosos 0',
      'Resueltas 0 de 4',
      'Ignoradas 0',
      'Para reclamar 0',
    ]);
  });

  it('moves ignored and to-claim lines out of the verdict chips', () => {
    expect(
      chips([
        { key: 'Cobro D', decision: 'correct' },
        { key: 'Cobro A', decision: 'disputed' },
      ])
    ).toEqual([
      'Cuadran 1',
      'Tarjeta incorrecta 0',
      'Tipo de pago incorrecto 1',
      'Valor distinto 1',
      'Sin registrar 0',
      'Sospechosos 0',
      'Resueltas 0 de 2',
      'Ignoradas 1',
      'Para reclamar 1',
    ]);
  });

  it('counts a fixed line as resolved once it matches', () => {
    const result = reconcile({
      statements: [nu],
      expenses: [
        expense({ description: 'Cobro A', amount: 10_000 }),
        expense({ description: 'Cobro B', amount: 20_000, method: 'debit' }),
      ],
      historyStart: '2026-01-01',
      decisions: [],
    });
    const a = nu.lines.find((l) => l.description === 'Cobro A')!;
    render(
      <AuditSummary
        summary={auditSummary(result, { [`s-nu#${a.key}`]: 'move_card' })}
      />
    );

    expect(screen.getByText('Resueltas 1 de 5')).toBeVisible();
  });
});
