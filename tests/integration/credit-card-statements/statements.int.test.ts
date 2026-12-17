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
import { DELETE as deleteStatement } from '@/app/api/card-statements/[id]/route';
import { POST as postDecision } from '@/app/api/card-statements/decisions/route';
import { GET as getCardSummaries } from '@/app/api/debt-obligations/cards/route';
import { POST as createDebt } from '@/app/api/debt-obligations/route';
import { DELETE as deleteDebt } from '@/app/api/debt-obligations/[id]/route';
import { withKeys } from '@/lib/card-statements/readers/common';
import {
  cleanupRun,
  createCard,
  createStatement,
  prefix,
  readRows,
} from './helpers';
import type { ParsedStatement } from '@/types/card-statements';

const request = (method: string, url: string, body?: unknown) =>
  new NextRequest(`http://test${url}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

const lastFour = String(Math.floor(1000 + Math.random() * 9000));
const debtIds: string[] = [];
let cardId: string;

const purchase = withKeys([
  {
    type: 'purchase',
    date: '2026-11-10',
    description: 'Panadería Aurora',
    amount: 50_000,
    installment: 1,
    installments: 1,
    principal: 50_000,
    interest: 0,
    commission: 0,
    balance: 0,
    rate: 2,
  },
]);

const parsed = (x: Partial<ParsedStatement> = {}): ParsedStatement => ({
  bank: 'nu',
  holder: 'Persona Prueba',
  lastFour,
  numbers: [lastFour],
  start: '2026-10-20',
  cutoff: '2026-11-18',
  dueDate: '2026-12-09',
  minimumPayment: 410_000,
  totalPayment: 3_200_000,
  totalBalance: 3_200_000,
  totalBalanceSource: 'printed',
  status: null,
  sumChecks: [],
  foreignSections: [],
  lines: purchase,
  ...x,
});

const NOVEMBER = parsed();
const OCTOBER = parsed({
  start: '2026-09-20',
  cutoff: '2026-10-19',
  dueDate: '2026-11-09',
  totalPayment: 1_000_000,
  totalBalance: 1_000_000,
});
const IMMEDIATE = parsed({
  start: '2026-11-19',
  cutoff: '2026-12-20',
  dueDate: null,
  totalPayment: 700_000,
  totalBalance: 700_000,
});

async function summaryOf(id: string) {
  const response = await getCardSummaries();
  expect(response.status).toBe(200);
  const body = await response.json();
  return (
    body.cards.find(
      (entry: { card: { id: string } }) => entry.card.id === id
    ) ?? null
  );
}

/** Statements the month view lists for the card, `month` being 0-indexed. */
async function monthOf(month: number, year: number) {
  const response = await listStatements(
    request('GET', `/api/card-statements?month=${month}&year=${year}`)
  );
  expect(response.status).toBe(200);
  const body = await response.json();
  return body.statements.filter(
    (s: { lastFour: string; bank: string }) =>
      s.lastFour === lastFour && s.bank === 'nu'
  );
}

const debtRows = (id: string) =>
  readRows(sql`SELECT * FROM debt_obligations WHERE credit_card_id = ${id}`);

const decisionsOf = (statementId: string) =>
  readRows<{ line_key: string; decision: string }>(
    sql`SELECT line_key, decision FROM card_statement_decisions
        WHERE statement_id = ${statementId}`
  );

beforeAll(async () => {
  cardId = (await createCard('statements', { last_four_digits: lastFour })).id;
  const created = await createDebt(
    request('POST', '/api/debt-obligations', {
      name: `${prefix}-debt`,
      credit_card_id: cardId,
      monto_original: 3_200_000,
      plazo_original: 12,
      cuotas_pendientes: 12,
      tasa_interes: 20,
      saldo_actual: 3_200_000,
      pago_mensual: 300_000,
    })
  );
  expect(created.status).toBe(201);
  debtIds.push((await created.json()).debt.id);
});

afterAll(async () => {
  for (const id of debtIds) await deleteDebt(request('DELETE', '/x'), ctx(id));
  await cleanupRun();
});

describe('statement persistence', () => {
  it('keeps two cutoffs of the same card side by side, newest first', async () => {
    const november = await createStatement(NOVEMBER);
    const october = await createStatement(OCTOBER);

    expect(november.replaced).toBe(false);
    expect(october.replaced).toBe(false);
    expect(october.id).not.toBe(november.id);

    const entry = await summaryOf(cardId);
    expect(
      entry.statements.map((s: { id: string; cutoff: string }) => ({
        id: s.id,
        cutoff: s.cutoff,
      }))
    ).toEqual([
      { id: november.id, cutoff: '2026-11-18' },
      { id: october.id, cutoff: '2026-10-19' },
    ]);
  });

  it('places each statement in the month of its due date', async () => {
    const dec = await monthOf(11, 2026);
    const nov = await monthOf(10, 2026);

    expect(dec.map((s: { cutoff: string }) => s.cutoff)).toEqual([
      '2026-11-18',
    ]);
    expect(nov.map((s: { cutoff: string }) => s.cutoff)).toEqual([
      '2026-10-19',
    ]);
    expect(dec[0].creditCardId).toBe(cardId);
    expect(dec[0].dueDate).toBe('2026-12-09');
    expect(dec[0].totalPayment).toBe(3_200_000);
  });

  it('places an immediate-payment statement in the month after its cutoff', async () => {
    const saved = await createStatement(IMMEDIATE);

    expect(saved.month).toBe(0);
    expect(saved.year).toBe(2027);
    const january = await monthOf(0, 2027);
    expect(january.map((s: { id: string }) => s.id)).toEqual([saved.id]);
    expect(january[0].dueDate).toBeNull();
  });

  it('replaces the same bank, last four and cutoff and keeps the decisions', async () => {
    const [stored] = await monthOf(11, 2026);
    const decided = await postDecision(
      request('POST', '/api/card-statements/decisions', {
        statementId: stored.id,
        key: purchase[0].key,
        decision: 'correct',
      })
    );
    expect(decided.status).toBe(200);

    const again = await createStatement(
      parsed({ totalPayment: 3_300_000, totalBalance: 3_300_000 })
    );

    expect(again).toEqual({
      id: stored.id,
      replaced: true,
      month: 11,
      year: 2026,
    });
    const [replaced] = await monthOf(11, 2026);
    expect(replaced.id).toBe(stored.id);
    expect(replaced.totalPayment).toBe(3_300_000);
    expect(await decisionsOf(stored.id)).toEqual([
      { line_key: purchase[0].key, decision: 'correct' },
    ]);
  });

  it('deletes the statement and its decisions and leaves the debts identical', async () => {
    const [stored] = await monthOf(11, 2026);
    const debtsBefore = await debtRows(cardId);
    expect(debtsBefore).toHaveLength(1);

    const removed = await deleteStatement(
      request('DELETE', `/api/card-statements/${stored.id}`),
      ctx(stored.id)
    );

    expect(removed.status).toBe(200);
    expect(await removed.json()).toEqual({ ok: true });
    expect(await decisionsOf(stored.id)).toEqual([]);
    expect(await monthOf(11, 2026)).toEqual([]);
    expect(await debtRows(cardId)).toEqual(debtsBefore);
  });

  it('drops the deleted statement from the card summary and keeps the others', async () => {
    const entry = await summaryOf(cardId);

    expect(entry.statements.map((s: { cutoff: string }) => s.cutoff)).toEqual([
      '2026-12-20',
      '2026-10-19',
    ]);
    expect(entry.debts_count).toBe(1);
  });
});
