/**
 * @jest-environment node
 *
 * Runs against the dedicated test database only. The integration config
 * (global setup and `setup-env.ts`) throws when TEST_DATABASE_URL is missing
 * or equals the real database, so a missing variable fails the run.
 */
import './setup-db';
import { NextRequest } from 'next/server';
import { sql } from '@/lib/db';
import { GET as listStatements } from '@/app/api/card-statements/route';
import { POST as postDecision } from '@/app/api/card-statements/decisions/route';
import {
  DELETE as deleteFix,
  POST as postFix,
} from '@/app/api/card-statements/fixes/route';
import { POST as createExpenseRoute } from '@/app/api/expenses/route';
import {
  GET as getExpense,
  PUT as putExpense,
} from '@/app/api/expenses/[id]/route';
import { auditStateOf, fixKeyOf } from '@/lib/card-statements/audit';
import { isPending } from '@/lib/card-statements/matching';
import { withKeys } from '@/lib/card-statements/readers/common';
import {
  cleanupRun,
  createCard,
  createCategory,
  createExpense,
  createPeriod,
  createStatement,
  prefix,
  readRows,
} from './helpers';
import type {
  ParsedStatement,
  ReconciledLine,
  ReconciliationResponse,
} from '@/types/card-statements';

const request = (method: string, url: string, body?: unknown) =>
  new NextRequest(`http://test${url}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

// A year no other suite uses, so no period or statement collides.
const YEAR = 2033;
const DAY = (n: number) => `${YEAR}-11-${String(n).padStart(2, '0')}`;
const name = (description: string) => `${prefix}-${description}`;

const charge = (description: string, date: string, amount: number) => ({
  type: 'purchase' as const,
  date,
  description: name(description),
  amount,
  installment: 1,
  installments: 1,
  principal: amount,
  interest: 0,
  commission: 0,
  balance: 0,
  rate: 2,
});

const lines = withKeys([
  charge('cash shop', DAY(5), 40_000),
  charge('other card shop', DAY(6), 55_000),
  charge('amount shop', DAY(7), 25_000),
  charge('missing shop', DAY(8), 33_000),
  charge('disputed shop', DAY(9), 21_000),
  charge('twin shop', DAY(10), 18_000),
  charge('twin shop', DAY(10), 18_000),
  {
    ...charge('abono', DAY(11), 100_000),
    type: 'payment',
    principal: 0,
  },
  {
    ...charge('devolución', DAY(12), 12_000),
    type: 'refund',
    principal: 0,
  },
  {
    ...charge('intereses corrientes', DAY(13), 9_000),
    type: 'fee',
    fee: 'interest',
    principal: 0,
    interest: 9_000,
  },
]);

const parsedStatement = (lastFour: string): ParsedStatement => ({
  bank: 'nu',
  holder: 'Persona Prueba',
  lastFour,
  numbers: [lastFour],
  start: `${YEAR}-10-20`,
  cutoff: DAY(18),
  dueDate: `${YEAR}-12-09`,
  minimumPayment: 100_000,
  totalPayment: 1_000_000,
  totalBalance: 1_000_000,
  totalBalanceSource: 'printed',
  status: null,
  sumChecks: [],
  foreignSections: [],
  lines,
});

interface Ids {
  cardA: string;
  cardB: string;
  statement: string;
  category: string;
  period: string;
  cash: string;
  otherCard: string;
  amount: string;
  twin: string;
  lastFourA: string;
}
const ids = {} as Ids;

async function reconciliation(): Promise<ReconciliationResponse> {
  const response = await listStatements(
    request('GET', `/api/card-statements?month=11&year=${YEAR}`)
  );
  expect(response.status).toBe(200);
  return response.json();
}

async function lineOf(description: string): Promise<ReconciledLine> {
  const data = await reconciliation();
  const found = data.result.lines.find(
    (l) =>
      l.statementId === ids.statement &&
      l.line.description === name(description)
  );
  if (!found) throw new Error(`No line for ${description}`);
  return found;
}

async function storedExpense(id: string) {
  const response = await getExpense(
    request('GET', `/api/expenses/${id}`),
    ctx(id)
  );
  expect(response.status).toBe(200);
  const e = await response.json();
  return {
    payment_method: e.payment_method,
    credit_card_id: e.credit_card_id,
    amount: Number(e.amount),
    date: String(e.date).slice(0, 10),
  };
}

const edit = async (id: string, body: Record<string, unknown>) => {
  const response = await putExpense(
    request('PUT', `/api/expenses/${id}`, body),
    ctx(id)
  );
  expect(response.status).toBe(200);
};

const record = async (
  key: string,
  fixType: string,
  expenseId: string | null,
  before: Record<string, unknown> | null
) => {
  const response = await postFix(
    request('POST', '/api/card-statements/fixes', {
      statementId: ids.statement,
      key,
      fixType,
      expenseId,
      before,
    })
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true });
};

const unrecord = async (key: string) => {
  const response = await deleteFix(
    request('DELETE', '/api/card-statements/fixes', {
      statementId: ids.statement,
      key,
    })
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ ok: true });
};

const fundBalances = () =>
  readRows<{ id: string; current_balance: string }>(
    sql`SELECT id, current_balance FROM funds ORDER BY id`
  );

beforeAll(async () => {
  const cardA = await createCard('a');
  const cardB = await createCard('b');
  ids.cardA = cardA.id;
  ids.cardB = cardB.id;
  ids.lastFourA = cardA.last_four_digits;
  ids.category = (await createCategory('shopping')).id;
  ids.period = (await createPeriod('nov', 10, YEAR)).id;
  const base = {
    categoryId: ids.category,
    periodId: ids.period,
  };

  // History starts before the statement, so a missing charge is not "old".
  await createExpense({
    ...base,
    date: `${YEAR}-01-05`,
    amount: 9_000,
    description: 'historia',
    paymentMethod: 'cash',
  });
  ids.cash = (
    await createExpense({
      ...base,
      date: DAY(5),
      amount: 40_000,
      description: 'cash shop',
      paymentMethod: 'cash',
    })
  ).id;
  ids.otherCard = (
    await createExpense({
      ...base,
      date: DAY(6),
      amount: 55_000,
      description: 'other card shop',
      creditCardId: ids.cardB,
    })
  ).id;
  ids.amount = (
    await createExpense({
      ...base,
      date: DAY(7),
      amount: 20_000,
      description: 'amount shop',
      creditCardId: ids.cardA,
    })
  ).id;
  ids.twin = (
    await createExpense({
      ...base,
      date: DAY(10),
      amount: 18_000,
      description: 'twin shop',
      creditCardId: ids.cardA,
    })
  ).id;

  ids.statement = (await createStatement(parsedStatement(ids.lastFourA))).id;
});

afterAll(async () => {
  await cleanupRun();
});

describe('audit of a statement against the registered expenses', () => {
  it('(a) flags a cash expense equal to a charge and resolves it by moving it to credit', async () => {
    const before = await lineOf('cash shop');
    expect(before.verdict).toBe('wrong_payment_method');
    expect(before.expenses.map((e) => e.id)).toEqual([ids.cash]);
    expect(auditStateOf(before, {})).toBe('pending');

    await edit(ids.cash, {
      payment_method: 'credit',
      credit_card_id: ids.cardA,
      date: DAY(5),
    });
    await record(before.line.key, 'to_credit', ids.cash, {
      payment_method: 'cash',
      credit_card_id: null,
    });

    const data = await reconciliation();
    const after = data.result.lines.find(
      (l) => l.statementId === ids.statement && l.line.key === before.line.key
    )!;
    expect(data.fixes[fixKeyOf(after)]).toBe('to_credit');
    expect(after.verdict).toBe('matches');
    expect(isPending(after)).toBe(false);
    expect(auditStateOf(after, data.fixes)).toBe('resolved');
  });

  it('(b) flags an expense on another card and resolves it by moving it', async () => {
    const before = await lineOf('other card shop');
    expect(before.verdict).toBe('wrong_card');

    await edit(ids.otherCard, {
      credit_card_id: ids.cardA,
      payment_method: 'credit',
      date: DAY(6),
    });
    await record(before.line.key, 'move_card', ids.otherCard, {
      credit_card_id: ids.cardB,
      payment_method: 'credit',
    });

    const data = await reconciliation();
    const after = data.result.lines.find(
      (l) => l.statementId === ids.statement && l.line.key === before.line.key
    )!;
    expect(after.verdict).toBe('matches');
    expect(auditStateOf(after, data.fixes)).toBe('resolved');
  });

  it('(c) flags an expense with another amount and resolves it by correcting the value', async () => {
    const before = await lineOf('amount shop');
    expect(before.verdict).toBe('different_amount');

    await edit(ids.amount, { amount: 25_000, date: DAY(7) });
    await record(before.line.key, 'amount', ids.amount, { amount: 20_000 });

    const data = await reconciliation();
    const after = data.result.lines.find(
      (l) => l.statementId === ids.statement && l.line.key === before.line.key
    )!;
    expect(after.verdict).toBe('matches');
    expect(auditStateOf(after, data.fixes)).toBe('resolved');
  });

  it('(d) registers a missing expense without a source fund and leaves the fund balances alone', async () => {
    const before = await lineOf('missing shop');
    expect(before.verdict).toBe('unregistered');
    const balances = await fundBalances();

    const created = await createExpenseRoute(
      request('POST', '/api/expenses', {
        category_id: ids.category,
        period_id: ids.period,
        date: DAY(8),
        amount: 33_000,
        description: name('missing shop'),
        payment_method: 'credit',
        credit_card_id: ids.cardA,
      })
    );
    expect(created.status).toBe(201);
    const { id } = await created.json();
    await record(before.line.key, 'register', id, null);

    const data = await reconciliation();
    const after = data.result.lines.find(
      (l) => l.statementId === ids.statement && l.line.key === before.line.key
    )!;
    expect(after.verdict).toBe('matches');
    expect(auditStateOf(after, data.fixes)).toBe('resolved');
    expect(await fundBalances()).toEqual(balances);
  });

  it('(e) undoing a fix restores the expense and the pending state', async () => {
    const original = await storedExpense(ids.cash);
    expect(original).toEqual({
      payment_method: 'credit',
      credit_card_id: ids.cardA,
      amount: 40_000,
      date: DAY(5),
    });
    const key = (await lineOf('cash shop')).line.key;

    await edit(ids.cash, {
      payment_method: 'cash',
      credit_card_id: null,
      date: DAY(5),
    });
    await unrecord(key);
    await unrecord(key);

    expect(await storedExpense(ids.cash)).toEqual({
      payment_method: 'cash',
      credit_card_id: null,
      amount: 40_000,
      date: DAY(5),
    });
    const data = await reconciliation();
    const line = data.result.lines.find(
      (l) => l.statementId === ids.statement && l.line.key === key
    )!;
    expect(data.fixes[fixKeyOf(line)]).toBeUndefined();
    expect(line.verdict).toBe('wrong_payment_method');
    expect(auditStateOf(line, data.fixes)).toBe('pending');
  });

  it('(f) re-uploading the same statement keeps the decisions and the fixes', async () => {
    const fixed = await lineOf('amount shop');
    const disputed = await lineOf('disputed shop');
    const decided = await postDecision(
      request('POST', '/api/card-statements/decisions', {
        statementId: ids.statement,
        key: disputed.line.key,
        decision: 'disputed',
      })
    );
    expect(decided.status).toBe(200);

    const again = await createStatement(parsedStatement(ids.lastFourA));
    expect(again.id).toBe(ids.statement);
    expect(again.replaced).toBe(true);

    const data = await reconciliation();
    expect(data.fixes[fixKeyOf(fixed)]).toBe('amount');
    const afterDisputed = data.result.lines.find(
      (l) => l.line.key === disputed.line.key && l.statementId === ids.statement
    )!;
    expect(afterDisputed.decision).toBe('disputed');
    expect(auditStateOf(afterDisputed, data.fixes)).toBe('to_claim');
  });

  it('(g) a fix recorded once shows as resolved in both reads of the same statement', async () => {
    const byMonth = await reconciliation();
    const byPeriod = await listStatements(
      request('GET', `/api/card-statements?period_id=${ids.period}`)
    );
    expect(byPeriod.status).toBe(200);
    const periodData: ReconciliationResponse = await byPeriod.json();
    const key = (await lineOf('amount shop')).line.key;
    const fixKey = `${ids.statement}#${key}`;

    expect(byMonth.fixes[fixKey]).toBe('amount');
    expect(periodData.fixes[fixKey]).toBe('amount');
  });

  it('(h) one expense that could match two charges backs only one of them', async () => {
    const data = await reconciliation();
    const twins = data.result.lines.filter(
      (l) =>
        l.statementId === ids.statement &&
        l.line.description === name('twin shop')
    );

    expect(twins).toHaveLength(2);
    expect(
      twins.filter((l) => l.expenses.some((e) => e.id === ids.twin))
    ).toHaveLength(1);
    expect(twins.map((l) => l.verdict).sort()).toEqual([
      'matches',
      expect.stringMatching(/^(unregistered|suspicious)$/),
    ]);
  });

  it('(i) payments, refunds and interest never become unregistered', async () => {
    const data = await reconciliation();
    const verdicts = Object.fromEntries(
      data.result.lines
        .filter((l) => l.statementId === ids.statement)
        .filter((l) =>
          ['abono', 'devolución', 'intereses corrientes'].some(
            (d) => l.line.description === name(d)
          )
        )
        .map((l) => [l.line.description.replace(`${prefix}-`, ''), l.verdict])
    );

    expect(verdicts).toEqual({
      abono: 'payment',
      devolución: 'refund',
      'intereses corrientes': 'bank_fee',
    });
  });
});
