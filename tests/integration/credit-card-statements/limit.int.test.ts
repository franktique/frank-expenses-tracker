/**
 * @jest-environment node
 *
 * Runs against the dedicated test database only. The integration config
 * (global setup and `setup-env.ts`) throws when TEST_DATABASE_URL is missing
 * or equals the real database, so a missing variable fails the run.
 */
import './setup-db';
import { NextRequest } from 'next/server';
import {
  GET as getCard,
  PUT as putCard,
} from '@/app/api/credit-cards/[id]/route';
import { GET as getCardSummaries } from '@/app/api/debt-obligations/cards/route';
import { POST as createDebt } from '@/app/api/debt-obligations/route';
import { DELETE as deleteDebt } from '@/app/api/debt-obligations/[id]/route';
import { cleanupRun, createCard, createStatement, prefix } from './helpers';
import type { ParsedStatement } from '@/types/card-statements';

const request = (method: string, body?: unknown) =>
  new NextRequest('http://test/api/credit-cards', {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });

const lastFour = String(Math.floor(1000 + Math.random() * 9000));
const debtIds: string[] = [];

const putLimit = (id: string, credit_limit: number) =>
  putCard(request('PUT', { credit_limit }), ctx(id));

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

const parsed = (totalBalance: number): ParsedStatement => ({
  bank: 'nu',
  holder: 'Persona Prueba',
  lastFour,
  numbers: [lastFour],
  start: '2026-10-20',
  cutoff: '2026-11-18',
  dueDate: '2026-12-09',
  minimumPayment: 410_000,
  totalPayment: 3_200_000,
  totalBalance,
  totalBalanceSource: 'printed',
  status: null,
  sumChecks: [],
  foreignSections: [],
  lines: [],
});

afterAll(async () => {
  for (const id of debtIds) await deleteDebt(request('DELETE'), ctx(id));
  await cleanupRun();
});

describe('card limit persistence', () => {
  let cardId: string;

  beforeAll(async () => {
    cardId = (await createCard('limit', { last_four_digits: lastFour })).id;
  });

  it('stores the limit as a number and reads it back', async () => {
    const saved = await putLimit(cardId, 10_000_000);
    expect(saved.status).toBe(200);

    const read = await getCard(request('GET'), ctx(cardId));
    expect((await read.json()).credit_limit).toBe(10_000_000);
  });

  it('stores 0 as null', async () => {
    await putLimit(cardId, 0);

    const read = await getCard(request('GET'), ctx(cardId));
    expect((await read.json()).credit_limit).toBeNull();
  });

  it('computes the available limit from the registered debts', async () => {
    await putLimit(cardId, 10_000_000);
    const created = await createDebt(
      new NextRequest('http://test/api/debt-obligations', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          name: `${prefix}-debt`,
          credit_card_id: cardId,
          monto_original: 3_200_000,
          plazo_original: 12,
          cuotas_pendientes: 12,
          tasa_interes: 20,
          saldo_actual: 3_200_000,
          pago_mensual: 300_000,
        }),
      })
    );
    expect(created.status).toBe(201);
    debtIds.push((await created.json()).debt.id);

    const entry = await summaryOf(cardId);

    expect(entry.debts_count).toBe(1);
    expect(entry.statements).toEqual([]);
    expect(entry.limit).toEqual({
      limit: 10_000_000,
      balance: 3_200_000,
      balanceSource: 'debts',
      balanceCutoff: null,
      available: 6_800_000,
      usedPercent: 32,
      overLimit: false,
      debtsBalance: 3_200_000,
      debtsDifference: null,
    });
  });

  it('switches the balance source to the statement once one is uploaded', async () => {
    const saved = await createStatement(parsed(3_000_000));

    const entry = await summaryOf(cardId);

    expect(entry.statements.map((s: { id: string }) => s.id)).toEqual([
      saved.id,
    ]);
    expect(entry.limit).toEqual({
      limit: 10_000_000,
      balance: 3_000_000,
      balanceSource: 'statement',
      balanceCutoff: '2026-11-18',
      available: 7_000_000,
      usedPercent: 30,
      overLimit: false,
      debtsBalance: 3_200_000,
      debtsDifference: 200_000,
    });
  });
});

describe('card visibility', () => {
  it('omits an inactive card that has no debts or statements', async () => {
    const card = await createCard('inactive');
    await putCard(request('PUT', { is_active: false }), ctx(card.id));

    expect(await summaryOf(card.id)).toBeNull();
  });

  it('lists an active card without debts', async () => {
    const card = await createCard('active');

    const entry = await summaryOf(card.id);

    expect(entry.debts_count).toBe(0);
    expect(entry.statements).toEqual([]);
    expect(entry.card.is_active).toBe(true);
  });
});
