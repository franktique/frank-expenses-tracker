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
import { POST as saveDecision } from '@/app/api/card-statements/decisions/route';
import { DELETE as deleteStatement } from '@/app/api/card-statements/[id]/route';
import { cleanupRun, createCard, createStatement, readRows } from './helpers';
import type { ParsedStatement } from '@/types/card-statements';

// These routes are created later in this feature; they are loaded by path at
// run time so the file typechecks before they exist.
const LIMIT_MIGRATION = '@/app/api/migrate-credit-card-limit/route';
const FIXES_ROUTE = '@/app/api/card-statements/fixes/route';

const request = (method: string, path: string, body?: unknown) =>
  new NextRequest(`http://test/api${path}`, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

const lastFour = String(Math.floor(1000 + Math.random() * 9000));

const parsed = (): ParsedStatement => ({
  bank: 'nu',
  holder: 'Persona Prueba',
  lastFour,
  numbers: [lastFour],
  start: '2026-10-20',
  cutoff: '2026-11-19',
  dueDate: '2026-12-09',
  minimumPayment: 40_000,
  totalPayment: 120_000,
  totalBalance: 40_000,
  totalBalanceSource: 'computed',
  status: null,
  sumChecks: [],
  foreignSections: [],
  lines: [
    {
      key: 'purchase|2026-11-10|panadería aurora|50000',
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
  ],
});

const LINE_KEY = 'purchase|2026-11-10|panadería aurora|50000';

async function postFix(statementId: string, fixType: string) {
  const { POST } = await import(FIXES_ROUTE);
  return POST(
    request('POST', '/card-statements/fixes', {
      statementId,
      key: LINE_KEY,
      fixType,
      expenseId: null,
      before: { credit_card_id: null, payment_method: 'cash' },
    })
  );
}

const fixesOf = (statementId: string) =>
  readRows<{ line_key: string; fix_type: string }>(
    sql`SELECT line_key, fix_type FROM card_statement_fixes
        WHERE statement_id = ${statementId}`
  );

const decisionsOf = (statementId: string) =>
  readRows<{ line_key: string; decision: string }>(
    sql`SELECT line_key, decision FROM card_statement_decisions
        WHERE statement_id = ${statementId}`
  );

// One card owns the statements: it is the only card with this last four, so
// saving a statement links it and the run cleanup finds it through the card.
beforeAll(async () => {
  await createCard('statements', { last_four_digits: lastFour });
});

afterAll(cleanupRun);

describe('credit_limit migration', () => {
  it('applies twice with the same result', async () => {
    const { POST } = await import(LIMIT_MIGRATION);
    const first: Response = await POST(request('POST', '/migrate'));
    const second: Response = await POST(request('POST', '/migrate'));

    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({
      success: true,
      message: 'Credit card credit_limit migration completed successfully',
    });
    expect(second.status).toBe(200);
    expect(await second.json()).toEqual({
      success: true,
      message: 'Credit card credit_limit migration completed successfully',
    });
  });

  it('adds a nullable BIGINT credit_limit column', async () => {
    const columns = await readRows(
      sql`SELECT column_name, data_type, is_nullable
          FROM information_schema.columns
          WHERE table_name = 'credit_cards' AND column_name = 'credit_limit'`
    );

    expect(columns).toEqual([
      {
        column_name: 'credit_limit',
        data_type: 'bigint',
        is_nullable: 'YES',
      },
    ]);
  });

  it('rejects a negative limit and leaves the row unchanged', async () => {
    const card = await createCard('limit', { credit_limit: 1_500_000 });

    await expect(
      sql`UPDATE credit_cards SET credit_limit = -1 WHERE id = ${card.id}`
    ).rejects.toThrow(/check_valid_credit_limit/);

    const rows = await readRows(
      sql`SELECT credit_limit FROM credit_cards WHERE id = ${card.id}`
    );
    expect(rows).toEqual([{ credit_limit: '1500000' }]);
  });
});

describe('card_statement_fixes table', () => {
  it('has the primary key (statement_id, line_key)', async () => {
    const columns = await readRows(
      sql`SELECT kcu.column_name
          FROM information_schema.table_constraints tc
          JOIN information_schema.key_column_usage kcu
            ON kcu.constraint_name = tc.constraint_name
           AND kcu.table_schema = tc.table_schema
          WHERE tc.table_name = 'card_statement_fixes'
            AND tc.constraint_type = 'PRIMARY KEY'
          ORDER BY kcu.ordinal_position`
    );

    expect(columns).toEqual([
      { column_name: 'statement_id' },
      { column_name: 'line_key' },
    ]);
  });

  it('limits fix_type to the five fix types', async () => {
    const checks = await readRows<{ definition: string }>(
      sql`SELECT pg_get_constraintdef(c.oid) AS definition
          FROM pg_constraint c
          WHERE c.conrelid = 'card_statement_fixes'::regclass
            AND c.contype = 'c'`
    );

    expect(checks).toHaveLength(1);
    for (const type of [
      'move_card',
      'to_credit',
      'amount',
      'register',
      'delete_duplicate',
    ]) {
      expect(checks[0].definition).toContain(`'${type}'`);
    }
  });

  it('has a foreign key to card_statements with ON DELETE CASCADE', async () => {
    const keys = await readRows(
      sql`SELECT pg_get_constraintdef(c.oid) AS definition
          FROM pg_constraint c
          WHERE c.conrelid = 'card_statement_fixes'::regclass
            AND c.contype = 'f'`
    );

    expect(keys).toEqual([
      {
        definition:
          'FOREIGN KEY (statement_id) REFERENCES card_statements(id) ON DELETE CASCADE',
      },
    ]);
  });

  it('keeps one fix per line and drops them with the statement', async () => {
    const saved = await createStatement(parsed());

    expect((await postFix(saved.id, 'move_card')).status).toBe(200);
    expect((await postFix(saved.id, 'to_credit')).status).toBe(200);
    expect(await fixesOf(saved.id)).toEqual([
      { line_key: LINE_KEY, fix_type: 'to_credit' },
    ]);

    const removed = await deleteStatement(
      request('DELETE', `/card-statements/${saved.id}`),
      { params: Promise.resolve({ id: saved.id }) }
    );

    expect(removed.status).toBe(200);
    expect(await removed.json()).toEqual({ ok: true });
    expect(await fixesOf(saved.id)).toEqual([]);
  });
});

describe('re-uploading a statement', () => {
  it('keeps the id, the decisions and the fixes', async () => {
    const first = await createStatement(parsed());
    const decided = await saveDecision(
      request('POST', '/card-statements/decisions', {
        statementId: first.id,
        key: LINE_KEY,
        decision: 'correct',
      })
    );
    expect(decided.status).toBe(200);
    expect((await postFix(first.id, 'to_credit')).status).toBe(200);

    const second = await createStatement({
      ...parsed(),
      minimumPayment: 45_000,
    });

    expect(second).toEqual({
      id: first.id,
      replaced: true,
      month: first.month,
      year: first.year,
    });
    expect(await decisionsOf(first.id)).toEqual([
      { line_key: LINE_KEY, decision: 'correct' },
    ]);
    expect(await fixesOf(first.id)).toEqual([
      { line_key: LINE_KEY, fix_type: 'to_credit' },
    ]);
  });
});
