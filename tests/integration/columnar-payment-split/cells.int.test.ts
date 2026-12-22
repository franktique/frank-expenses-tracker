import './setup-db';
import { randomUUID } from 'crypto';
import {
  addExpenseRow,
  cleanupRun,
  createCategory,
  createPlan,
  getCells,
  getPlan,
  putCells,
  readRows,
} from './helpers';
import { sql } from '@/lib/db';

describe('columnar cells with payment type', () => {
  afterAll(cleanupRun);

  it('upserts debit and credit of the same row and month independently', async () => {
    const plan = await createPlan('upsert');
    const category = await createCategory('upsert-cat');
    const expense = await addExpenseRow(plan.id, category.id);
    const month = plan.startMonthKey;

    const created = await putCells(plan.id, [
      {
        rowId: expense.id,
        monthKey: month,
        paymentType: 'debit',
        amount: '100',
      },
      {
        rowId: expense.id,
        monthKey: month,
        paymentType: 'credit',
        amount: '40',
      },
    ]);
    expect(created.applied).toBe(2);
    expect(created.skipped).toBe(0);
    expect(created.conflict).toBe(false);
    expect(await getCells(plan.id)).toEqual([
      {
        rowId: expense.id,
        monthKey: month,
        paymentType: 'credit',
        amount: '40',
      },
      {
        rowId: expense.id,
        monthKey: month,
        paymentType: 'debit',
        amount: '100',
      },
    ]);

    await putCells(plan.id, [
      {
        rowId: expense.id,
        monthKey: month,
        paymentType: 'credit',
        amount: '75.5',
      },
    ]);
    expect(await getCells(plan.id)).toEqual([
      {
        rowId: expense.id,
        monthKey: month,
        paymentType: 'credit',
        amount: '75.5',
      },
      {
        rowId: expense.id,
        monthKey: month,
        paymentType: 'debit',
        amount: '100',
      },
    ]);
  });

  it('"0" deletes only the cell of that payment type', async () => {
    const plan = await createPlan('delete');
    const category = await createCategory('delete-cat');
    const expense = await addExpenseRow(plan.id, category.id);
    const month = plan.startMonthKey + 1;
    await putCells(plan.id, [
      {
        rowId: expense.id,
        monthKey: month,
        paymentType: 'debit',
        amount: '10',
      },
      {
        rowId: expense.id,
        monthKey: month,
        paymentType: 'credit',
        amount: '20',
      },
    ]);

    await putCells(plan.id, [
      {
        rowId: expense.id,
        monthKey: month,
        paymentType: 'credit',
        amount: '0',
      },
    ]);
    expect(await getCells(plan.id)).toEqual([
      {
        rowId: expense.id,
        monthKey: month,
        paymentType: 'debit',
        amount: '10',
      },
    ]);

    await putCells(plan.id, [
      { rowId: expense.id, monthKey: month, paymentType: 'debit', amount: '0' },
    ]);
    expect(await getCells(plan.id)).toEqual([]);
  });

  it('skips and counts credit on income and saving rows', async () => {
    const plan = await createPlan('non-split');
    const month = plan.startMonthKey;

    const result = await putCells(plan.id, [
      {
        rowId: plan.incomeRowId,
        monthKey: month,
        paymentType: 'credit',
        amount: '999',
      },
      {
        rowId: plan.incomeRowId,
        monthKey: month,
        paymentType: 'debit',
        amount: '500',
      },
      {
        rowId: plan.savingRowId,
        monthKey: month,
        paymentType: 'credit',
        amount: '1',
      },
    ]);

    expect(result.applied).toBe(1);
    expect(result.skipped).toBe(2);
    expect(await getCells(plan.id)).toEqual([
      {
        rowId: plan.incomeRowId,
        monthKey: month,
        paymentType: 'debit',
        amount: '500',
      },
    ]);
  });

  it('stores withdrawals on saving rows and skips negatives elsewhere', async () => {
    const plan = await createPlan('withdrawal');
    const category = await createCategory('withdrawal-cat');
    const expense = await addExpenseRow(plan.id, category.id);
    const change = (rowId: string, amount: string) => ({
      rowId,
      monthKey: plan.startMonthKey,
      paymentType: 'debit' as const,
      amount,
    });

    const result = await putCells(plan.id, [
      change(plan.savingRowId, '-500000'),
      change(plan.incomeRowId, '-1'),
      change(expense.id, '-2'),
    ]);
    expect(result.applied).toBe(1);
    expect(result.skipped).toBe(2);
    expect(await getCells(plan.id)).toEqual([
      change(plan.savingRowId, '-500000'),
    ]);

    await putCells(plan.id, [change(plan.savingRowId, '0')]);
    expect(await getCells(plan.id)).toEqual([]);
  });

  it('keeps one cell per payment type in the database', async () => {
    const plan = await createPlan('primary-key');
    const category = await createCategory('primary-key-cat');
    const expense = await addExpenseRow(plan.id, category.id);
    const month = plan.startMonthKey + 2;
    // The same cell twice in one request: the last write wins.
    await putCells(plan.id, [
      {
        rowId: expense.id,
        monthKey: month,
        paymentType: 'credit',
        amount: '1',
      },
      {
        rowId: expense.id,
        monthKey: month,
        paymentType: 'credit',
        amount: '2',
      },
      { rowId: expense.id, monthKey: month, paymentType: 'debit', amount: '3' },
    ]);

    const stored = await readRows<{ payment_type: string; amount: string }>(
      sql`SELECT payment_type, amount::text AS amount
          FROM columnar_plan_cells
          WHERE row_id = ${expense.id}::uuid AND month_key = ${month}
          ORDER BY payment_type`
    );
    expect(stored).toEqual([
      { payment_type: 'credit', amount: '2.00' },
      { payment_type: 'debit', amount: '3.00' },
    ]);
  });

  it('every write bumps the plan revision by one', async () => {
    const plan = await createPlan('revision');
    const before = (await getPlan(plan.id)).plan.revision;

    const result = await putCells(plan.id, [
      {
        rowId: plan.incomeRowId,
        monthKey: plan.startMonthKey,
        paymentType: 'debit',
        amount: '5',
      },
    ]);

    expect(result.revision).toBe(before + 1);
    expect(result.conflict).toBe(false);
    expect((await getPlan(plan.id)).plan.revision).toBe(before + 1);
  });

  it('persists a preload-shaped batch: both slots of existing and created rows', async () => {
    const plan = await createPlan('preload');
    const category = await createCategory('preload-cat');
    const newCategory = await createCategory('preload-new-cat');
    const existing = await addExpenseRow(plan.id, category.id);
    const created = randomUUID();
    const month = plan.startMonthKey;
    const nextMonth = month + 1;

    const result = await putCells(
      plan.id,
      [
        {
          rowId: plan.incomeRowId,
          monthKey: month,
          paymentType: 'debit',
          amount: '8000',
        },
        {
          rowId: existing.id,
          monthKey: month,
          paymentType: 'debit',
          amount: '50',
        },
        {
          rowId: existing.id,
          monthKey: month,
          paymentType: 'credit',
          amount: '40',
        },
        {
          rowId: created,
          monthKey: month,
          paymentType: 'credit',
          amount: '12.5',
        },
        {
          rowId: created,
          monthKey: nextMonth,
          paymentType: 'debit',
          amount: '3',
        },
      ],
      [{ id: created, section: 'expense', categoryId: newCategory.id }]
    );
    expect(result.applied).toBe(5);
    expect(result.skipped).toBe(0);
    expect(result.conflict).toBe(false);

    // Reload: a fresh read of the plan shows the new row and every slot.
    const reloaded = await getPlan(plan.id);
    expect(reloaded.rows.find((r) => r.id === created)).toEqual({
      id: created,
      section: 'expense',
      name: newCategory.name,
      categoryId: newCategory.id,
      categoryDeleted: false,
      subgroupId: null,
      displayOrder: expect.any(Number),
      isHidden: false,
    });
    expect(await getCells(plan.id)).toEqual(
      [
        {
          rowId: plan.incomeRowId,
          monthKey: month,
          paymentType: 'debit',
          amount: '8000',
        },
        {
          rowId: existing.id,
          monthKey: month,
          paymentType: 'credit',
          amount: '40',
        },
        {
          rowId: existing.id,
          monthKey: month,
          paymentType: 'debit',
          amount: '50',
        },
        {
          rowId: created,
          monthKey: month,
          paymentType: 'credit',
          amount: '12.5',
        },
        {
          rowId: created,
          monthKey: nextMonth,
          paymentType: 'debit',
          amount: '3',
        },
      ].sort(
        (a, b) =>
          a.rowId.localeCompare(b.rowId) ||
          a.monthKey - b.monthKey ||
          a.paymentType.localeCompare(b.paymentType)
      )
    );
  });

  it('a replace-shaped preload with a zero credit clears only that slot', async () => {
    const plan = await createPlan('preload-replace');
    const category = await createCategory('preload-replace-cat');
    const expense = await addExpenseRow(plan.id, category.id);
    const month = plan.startMonthKey;
    await putCells(plan.id, [
      { rowId: expense.id, monthKey: month, paymentType: 'debit', amount: '9' },
      {
        rowId: expense.id,
        monthKey: month,
        paymentType: 'credit',
        amount: '7',
      },
    ]);

    await putCells(plan.id, [
      {
        rowId: expense.id,
        monthKey: month,
        paymentType: 'debit',
        amount: '60',
      },
      {
        rowId: expense.id,
        monthKey: month,
        paymentType: 'credit',
        amount: '0',
      },
    ]);

    expect(await getCells(plan.id)).toEqual([
      {
        rowId: expense.id,
        monthKey: month,
        paymentType: 'debit',
        amount: '60',
      },
    ]);
  });

  it('persists a fill-shaped batch across the plan months in one request', async () => {
    const plan = await createPlan('fill');
    const category = await createCategory('fill-cat');
    const expense = await addExpenseRow(plan.id, category.id);
    const first = plan.startMonthKey;
    const filled = Array.from({ length: 11 }, (_, i) => first + 1 + i);
    const changes = [
      { rowId: expense.id, paymentType: 'credit' as const, amount: '80000' },
      { rowId: plan.incomeRowId, paymentType: 'debit' as const, amount: '500' },
    ].flatMap((source) => filled.map((monthKey) => ({ ...source, monthKey })));

    const result = await putCells(plan.id, changes);
    expect(result.applied).toBe(22);
    expect(result.skipped).toBe(0);
    expect(result.conflict).toBe(false);

    // Reload: the filled slot persisted in every month, the other slot is empty.
    expect(await getCells(plan.id)).toEqual(
      [
        ...filled.map((monthKey) => ({
          rowId: expense.id,
          monthKey,
          paymentType: 'credit',
          amount: '80000',
        })),
        ...filled.map((monthKey) => ({
          rowId: plan.incomeRowId,
          monthKey,
          paymentType: 'debit',
          amount: '500',
        })),
      ].sort(
        (a, b) =>
          a.rowId.localeCompare(b.rowId) ||
          a.monthKey - b.monthKey ||
          a.paymentType.localeCompare(b.paymentType)
      )
    );
  });

  it('accepts a batch of exactly 24000 changes in one PUT and keeps the valid ones', async () => {
    const plan = await createPlan('fill-limit');
    const category = await createCategory('fill-limit-cat');
    const expense = await addExpenseRow(plan.id, category.id);
    const first = plan.startMonthKey;
    const inRange = Array.from({ length: 12 }, (_, i) => first + i).map(
      (monthKey) => ({
        rowId: expense.id,
        monthKey,
        paymentType: 'credit' as const,
        amount: '25',
      })
    );
    // Months past the plan are skipped by the route; they fill the batch up
    // to the maximum accepted size with distinct cells.
    const outOfRange = Array.from(
      { length: 24000 - inRange.length },
      (_, i) => ({
        rowId: expense.id,
        monthKey: first + 1000 + i,
        paymentType: 'debit' as const,
        amount: '1',
      })
    );

    const result = await putCells(plan.id, [...inRange, ...outOfRange]);
    expect(result.applied).toBe(12);
    expect(result.skipped).toBe(24000 - 12);
    expect(result.conflict).toBe(false);
    expect(await getCells(plan.id)).toEqual(
      inRange.map((c) => ({ ...c })).sort((a, b) => a.monthKey - b.monthKey)
    );
  });
});
