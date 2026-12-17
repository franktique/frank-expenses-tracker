import { sql } from '@/lib/db';
import { toStatement } from '@/lib/card-statements/server';
import {
  cardLimitSummary,
  visibleCards,
  type CardSummary,
  type CardSummaryCard,
  type StatementSummary,
} from './card-limit';
import type { AppCard, StoredStatement } from '@/types/card-statements';

export function summarizeStatement(s: StoredStatement): StatementSummary {
  return {
    id: s.id,
    bank: s.bank,
    lastFour: s.lastFour,
    cutoff: s.cutoff,
    start: s.start,
    dueDate: s.dueDate,
    paymentMonth: s.paymentMonth,
    paymentYear: s.paymentYear,
    totalPayment: s.totalPayment,
    minimumPayment: s.minimumPayment,
    totalBalance: s.totalBalance,
    totalBalanceSource: s.totalBalanceSource,
    paymentCategoryId: s.paymentCategoryId,
    sumChecksOk: s.sumChecks.every((check) => check.matches),
  };
}

/**
 * Tarjetas visibles con su cupo y extractos. Una consulta por tabla: tarjetas,
 * suma de deudas activas por tarjeta y extractos.
 */
export async function loadCardSummaries(): Promise<CardSummary[]> {
  const cardRows = await sql`
    SELECT id, bank_name, franchise, last_four_digits, is_active, cutoff_day,
           credit_limit
    FROM credit_cards
  `;
  const debtRows = await sql`
    SELECT credit_card_id,
           COUNT(*)::int AS debts_count,
           COALESCE(SUM(saldo_actual), 0) AS balance
    FROM debt_obligations
    WHERE is_active = true AND credit_card_id IS NOT NULL
    GROUP BY credit_card_id
  `;
  const statementRows = await sql`
    SELECT id, credit_card_id, payment_category_id, payment_month,
           payment_year, data
    FROM card_statements
    ORDER BY cutoff_date DESC
  `;

  const cards: CardSummaryCard[] = cardRows.map((row: any) => ({
    id: row.id,
    bank_name: row.bank_name,
    franchise: row.franchise,
    last_four_digits: row.last_four_digits,
    is_active: row.is_active,
    cutoff_day: row.cutoff_day ?? null,
    credit_limit: row.credit_limit == null ? null : Number(row.credit_limit),
  }));
  const appCards: AppCard[] = cards.map((c) => ({
    id: c.id,
    bank: c.bank_name,
    lastFour: c.last_four_digits,
    active: c.is_active,
  }));
  const debtsByCard = new Map<string, { count: number; balance: number }>(
    debtRows.map((row: any) => [
      row.credit_card_id,
      { count: Number(row.debts_count), balance: Number(row.balance) },
    ])
  );
  const statements = statementRows
    .map((row: any) => toStatement(row, appCards))
    .sort((a: StoredStatement, b: StoredStatement) =>
      b.cutoff.localeCompare(a.cutoff)
    );

  const entries = cards.map((card): CardSummary => {
    const own = statements.filter((s: StoredStatement) =>
      s.cardIds.includes(card.id)
    );
    const debts = debtsByCard.get(card.id) ?? { count: 0, balance: 0 };
    return {
      card,
      debts_count: debts.count,
      limit: cardLimitSummary({
        limit: card.credit_limit,
        debtsBalance: debts.balance,
        statement: own[0]
          ? { totalBalance: own[0].totalBalance, cutoff: own[0].cutoff }
          : null,
      }),
      statements: own.map(summarizeStatement),
    };
  });
  return visibleCards(entries);
}
