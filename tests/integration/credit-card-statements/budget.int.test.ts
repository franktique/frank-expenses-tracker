/**
 * @jest-environment node
 *
 * Runs against the dedicated test database only. The integration config
 * (global setup and `setup-env.ts`) throws when TEST_DATABASE_URL is missing
 * or equals the real database, so a missing variable fails the run.
 */
import './setup-db';
import { NextRequest } from 'next/server';
import { GET as listStatements } from '@/app/api/card-statements/route';
import { PATCH as patchStatement } from '@/app/api/card-statements/[id]/route';
import { POST as saveBudget } from '@/app/api/budgets/route';
import { compareWithBudget } from '@/lib/card-statements/budget-comparison';
import { withKeys } from '@/lib/card-statements/readers/common';
import {
  cleanupRun,
  createCard,
  createCategory,
  createExpense,
  createPeriod,
  createStatement,
  prefix,
} from './helpers';
import type {
  ParsedStatement,
  ReconciliationResponse,
} from '@/types/card-statements';

const request = (method: string, url: string, body?: unknown) =>
  new NextRequest(`http://test${url}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

// Years far from the other suites so no period or statement collides.
const YEAR = 2031;
const BAKERY = 'Panadería Aurora';
const BOOKSHOP = 'Librería Central';

const lastFourA = String(Math.floor(1000 + Math.random() * 4000));
const lastFourB = String(Math.floor(5000 + Math.random() * 4000));

const purchase = (description: string, date: string, amount: number) =>
  withKeys([
    {
      type: 'purchase',
      date,
      description: `${prefix}-${description}`,
      amount,
      installment: 1,
      installments: 1,
      principal: amount,
      interest: 0,
      commission: 0,
      balance: 0,
      rate: 2,
    },
  ]);

const parsed = (
  lastFour: string,
  x: Partial<ParsedStatement>
): ParsedStatement => ({
  bank: 'nu',
  holder: 'Persona Prueba',
  lastFour,
  numbers: [lastFour],
  start: `${YEAR}-10-20`,
  cutoff: `${YEAR}-11-18`,
  dueDate: `${YEAR}-12-09`,
  minimumPayment: 410_000,
  totalPayment: 3_200_000,
  totalBalance: 3_200_000,
  totalBalanceSource: 'printed',
  status: null,
  sumChecks: [],
  foreignSections: [],
  lines: [],
  ...x,
});

interface Ids {
  cardA: string;
  cardB: string;
  payCategory: string;
  decPeriod: string;
  statementA: string;
  statementB: string;
  statementJanuary: string;
  matchedExpense: string;
  leftoverExpense: string;
}
const ids = {} as Ids;

async function month(m: number, y: number): Promise<ReconciliationResponse> {
  const response = await listStatements(
    request('GET', `/api/card-statements?month=${m}&year=${y}`)
  );
  expect(response.status).toBe(200);
  return response.json();
}

const mine = (data: ReconciliationResponse) =>
  data.statements.filter((s) =>
    [ids.statementA, ids.statementB, ids.statementJanuary].includes(s.id)
  );

beforeAll(async () => {
  ids.cardA = (await createCard('a', { last_four_digits: lastFourA })).id;
  ids.cardB = (await createCard('b', { last_four_digits: lastFourB })).id;
  ids.payCategory = (await createCategory('pay')).id;
  const shopping = (await createCategory('shopping')).id;
  const novPeriod = (await createPeriod('nov', 10, YEAR)).id;
  ids.decPeriod = (await createPeriod('dec', 11, YEAR)).id;

  const budget = await saveBudget(
    request('POST', '/api/budgets', {
      categoryId: ids.payCategory,
      periodId: ids.decPeriod,
      expectedAmount: 5_000_000,
      paymentMethod: 'credit',
    })
  );
  expect(budget.status).toBe(200);

  // Paid so far in the due month, in the payment category.
  await createExpense({
    categoryId: ids.payCategory,
    periodId: ids.decPeriod,
    date: `${YEAR}-12-02`,
    amount: 1_000_000,
    description: 'pago parcial',
    paymentMethod: 'cash',
  });
  // Inside the statement range but budgeted in another period.
  ids.matchedExpense = (
    await createExpense({
      categoryId: shopping,
      periodId: novPeriod,
      date: `${YEAR}-11-10`,
      amount: 50_000,
      description: BAKERY,
      creditCardId: ids.cardA,
    })
  ).id;
  // Registered on the card in range, never charged by the bank.
  ids.leftoverExpense = (
    await createExpense({
      categoryId: shopping,
      periodId: novPeriod,
      date: `${YEAR}-11-12`,
      amount: 77_000,
      description: 'compra no cobrada',
      creditCardId: ids.cardA,
    })
  ).id;

  ids.statementA = (
    await createStatement(
      parsed(lastFourA, { lines: purchase(BAKERY, `${YEAR}-11-10`, 50_000) })
    )
  ).id;
  ids.statementB = (
    await createStatement(
      parsed(lastFourB, {
        totalPayment: 800_000,
        minimumPayment: 90_000,
        totalBalance: 800_000,
        lines: purchase(BOOKSHOP, `${YEAR}-11-15`, 30_000),
      })
    )
  ).id;
  // Due in January of the next year, a month without a period.
  ids.statementJanuary = (
    await createStatement(
      parsed(lastFourA, {
        start: `${YEAR}-11-19`,
        cutoff: `${YEAR}-12-18`,
        dueDate: `${YEAR + 1}-01-09`,
        totalPayment: 600_000,
        minimumPayment: 60_000,
        totalBalance: 600_000,
      })
    )
  ).id;

  for (const id of [ids.statementA, ids.statementB, ids.statementJanuary]) {
    const patched = await patchStatement(
      request('PATCH', `/api/card-statements/${id}`, {
        paymentCategoryId: ids.payCategory,
      }),
      ctx(id)
    );
    expect(patched.status).toBe(200);
  }
});

afterAll(async () => {
  await cleanupRun();
});

describe('statement and budget relation', () => {
  it('matches the expense inside the statement range whatever its budget period', async () => {
    const data = await month(11, YEAR);
    const line = data.result.lines.find(
      (l) => l.statementId === ids.statementA
    );

    expect(line?.verdict).toBe('matches');
    expect(line?.expenses.map((e) => e.id)).toEqual([ids.matchedExpense]);
    expect(line?.expenses[0].period).toBe(`${prefix}-nov`);
  });

  it('lists the registered expense the statement does not charge as a leftover', async () => {
    const data = await month(11, YEAR);
    const leftovers = data.result.leftovers.filter(
      (l) => l.statementId === ids.statementA
    );

    expect(
      leftovers.map((l) => ({
        id: l.expense.id,
        type: l.type,
        twin: l.twin,
        decision: l.decision,
      }))
    ).toEqual([
      {
        id: ids.leftoverExpense,
        type: 'not_charged',
        twin: null,
        decision: null,
      },
    ]);
  });

  it('sums the totals of the two cards that share the payment category', async () => {
    const data = await month(11, YEAR);
    const comparison = compareWithBudget(
      mine(data),
      data.budgets,
      ids.payCategory,
      {
        period: data.period && { id: data.period.id, name: data.period.name },
        month: 11,
        year: YEAR,
      }
    );

    expect(data.budgets).toEqual({
      [ids.payCategory]: { expected: 5_000_000, paid: 1_000_000 },
    });
    expect(comparison).toEqual({
      categoryId: ids.payCategory,
      statementIds: expect.arrayContaining([ids.statementA, ids.statementB]),
      totalPayment: 4_000_000,
      minimumPayment: 500_000,
      period: { id: ids.decPeriod, name: `${prefix}-dec` },
      expected: 5_000_000,
      paid: 1_000_000,
      diffTotal: 1_000_000,
      diffMinimum: 4_500_000,
      remainingTotal: 3_000_000,
      remainingMinimum: 0,
    });
    expect(comparison?.statementIds).toHaveLength(2);
  });

  it('reports no period for a due month that has none', async () => {
    const data = await month(0, YEAR + 1);
    const comparison = compareWithBudget(
      mine(data),
      data.budgets,
      ids.payCategory,
      {
        period: data.period && { id: data.period.id, name: data.period.name },
        month: 0,
        year: YEAR + 1,
      }
    );

    expect(data.period).toBeNull();
    expect(comparison).toEqual({
      categoryId: ids.payCategory,
      statementIds: [ids.statementJanuary],
      totalPayment: 600_000,
      minimumPayment: 60_000,
      period: null,
      expected: null,
      paid: null,
      diffTotal: null,
      diffMinimum: null,
      remainingTotal: null,
      remainingMinimum: null,
    });
  });
});
