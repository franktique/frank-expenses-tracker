import './setup-db';
import { readFileSync } from 'fs';
import path from 'path';
import { NextRequest } from 'next/server';
import { sql } from '@/lib/db';
import { POST as migrate } from '@/app/api/migrate-columnar-payment-split/route';
import {
  addExpenseRow,
  cleanupRun,
  createCategory,
  createPlan,
  getCells,
  putCells,
  readRows,
} from './helpers';

const ROLLBACK_SQL = readFileSync(
  path.resolve(process.cwd(), 'scripts/rollback-columnar-payment-split.sql'),
  'utf8'
);

const MAX_AMOUNT = '999999999999';

async function runMigration() {
  const response = await migrate();
  return { status: response.status, body: await response.json() };
}

/**
 * Applies the rollback script statement by statement.
 * No endpoint rolls the schema back: this is the only way to reach the
 * pre-migration schema (direct DB write).
 */
async function rollbackToLegacySchema() {
  const statements = ROLLBACK_SQL.split('\n')
    .filter((line) => !line.trim().startsWith('--'))
    .join('\n')
    .split(';')
    .map((s) => s.trim())
    .filter(Boolean);
  for (const statement of statements) await sql.query(statement);
}

async function readLegacyCells(rowId: string) {
  return readRows<{ month_key: number; amount: string }>(
    sql`SELECT month_key, amount::text AS amount
        FROM columnar_plan_cells
        WHERE row_id = ${rowId}::uuid
        ORDER BY month_key`
  );
}

async function readPaymentTypes(rowId: string) {
  return readRows<{ month_key: number; payment_type: string; amount: string }>(
    sql`SELECT month_key, payment_type, amount::text AS amount
        FROM columnar_plan_cells
        WHERE row_id = ${rowId}::uuid
        ORDER BY month_key, payment_type`
  );
}

const asNumbers = (rows: { amount: string }[]) =>
  rows.map((r) => Number(r.amount));

describe('columnar payment split migration', () => {
  afterAll(async () => {
    // Leave the schema migrated for the other suites.
    await runMigration();
    await cleanupRun();
  });

  it('keeps pre-migration cells in debit with identical amounts', async () => {
    const plan = await createPlan('legacy');
    const base = plan.startMonthKey;

    await rollbackToLegacySchema();
    // Seed the legacy table: no endpoint writes the pre-migration schema.
    await sql`
      INSERT INTO columnar_plan_cells (row_id, month_key, amount)
      VALUES (${plan.incomeRowId}::uuid, ${base}, 1500000.5),
             (${plan.incomeRowId}::uuid, ${base + 1}, 2000000),
             (${plan.incomeRowId}::uuid, ${base + 2}, 0.01)`;
    expect(asNumbers(await readLegacyCells(plan.incomeRowId))).toEqual([
      1500000.5, 2000000, 0.01,
    ]);

    const result = await runMigration();
    expect(result.status).toBe(200);
    expect(result.body.success).toBe(true);
    expect(result.body.message).toBe(
      'Migración Débito/Crédito del plan columnar aplicada'
    );
    expect(result.body.cells.credit).toBe(0);

    expect(await readPaymentTypes(plan.incomeRowId)).toEqual([
      { month_key: base, payment_type: 'debit', amount: '1500000.50' },
      { month_key: base + 1, payment_type: 'debit', amount: '2000000.00' },
      { month_key: base + 2, payment_type: 'debit', amount: '0.01' },
    ]);
    expect(await getCells(plan.id)).toEqual([
      {
        rowId: plan.incomeRowId,
        monthKey: base,
        paymentType: 'debit',
        amount: '1500000.5',
      },
      {
        rowId: plan.incomeRowId,
        monthKey: base + 1,
        paymentType: 'debit',
        amount: '2000000',
      },
      {
        rowId: plan.incomeRowId,
        monthKey: base + 2,
        paymentType: 'debit',
        amount: '0.01',
      },
    ]);
  });

  it('a second run changes nothing', async () => {
    const plan = await createPlan('twice');
    await putCells(plan.id, [
      {
        rowId: plan.incomeRowId,
        monthKey: plan.startMonthKey,
        paymentType: 'debit',
        amount: '700',
      },
    ]);
    const before = await readPaymentTypes(plan.incomeRowId);

    const first = await runMigration();
    const second = await runMigration();

    expect(second.status).toBe(200);
    expect(second.body).toEqual(first.body);
    expect(await readPaymentTypes(plan.incomeRowId)).toEqual(before);
    expect(before).toEqual([
      {
        month_key: plan.startMonthKey,
        payment_type: 'debit',
        amount: '700.00',
      },
    ]);
  });

  it('GET answers 405 and does not touch the schema', async () => {
    const { GET } =
      await import('@/app/api/migrate-columnar-payment-split/route');
    const response = await GET();
    expect(response.status).toBe(405);
    expect(await response.json()).toEqual({
      success: false,
      error:
        'Este endpoint solo acepta POST. Usa POST /api/migrate-columnar-payment-split.',
    });
  });

  it('rollback folds credit into debit, capped at the maximum amount', async () => {
    const plan = await createPlan('rollback');
    const category = await createCategory('rollback-cat');
    const expense = await addExpenseRow(plan.id, category.id);
    const base = plan.startMonthKey;
    await putCells(plan.id, [
      // debit + credit in the same month are added
      {
        rowId: expense.id,
        monthKey: base,
        paymentType: 'debit',
        amount: '300',
      },
      {
        rowId: expense.id,
        monthKey: base,
        paymentType: 'credit',
        amount: '200',
      },
      // credit without debit becomes debit
      {
        rowId: expense.id,
        monthKey: base + 1,
        paymentType: 'credit',
        amount: '50.25',
      },
      // the sum is capped at the maximum amount
      {
        rowId: expense.id,
        monthKey: base + 2,
        paymentType: 'debit',
        amount: MAX_AMOUNT,
      },
      {
        rowId: expense.id,
        monthKey: base + 2,
        paymentType: 'credit',
        amount: '5',
      },
    ]);
    expect(await readPaymentTypes(expense.id)).toEqual([
      { month_key: base, payment_type: 'credit', amount: '200.00' },
      { month_key: base, payment_type: 'debit', amount: '300.00' },
      { month_key: base + 1, payment_type: 'credit', amount: '50.25' },
      { month_key: base + 2, payment_type: 'credit', amount: '5.00' },
      {
        month_key: base + 2,
        payment_type: 'debit',
        amount: `${MAX_AMOUNT}.00`,
      },
    ]);

    await rollbackToLegacySchema();

    expect(await readLegacyCells(expense.id)).toEqual([
      { month_key: base, amount: '500.00' },
      { month_key: base + 1, amount: '50.25' },
      { month_key: base + 2, amount: `${MAX_AMOUNT}.00` },
    ]);

    // Migrating again restores the split schema with everything in debit.
    const result = await runMigration();
    expect(result.status).toBe(200);
    expect(await readPaymentTypes(expense.id)).toEqual([
      { month_key: base, payment_type: 'debit', amount: '500.00' },
      { month_key: base + 1, payment_type: 'debit', amount: '50.25' },
      {
        month_key: base + 2,
        payment_type: 'debit',
        amount: `${MAX_AMOUNT}.00`,
      },
    ]);
  });
});
