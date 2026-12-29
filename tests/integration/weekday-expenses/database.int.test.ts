import { sql } from '@/lib/db';
import {
  cleanUp,
  createCategory,
  createExpense,
  createPeriod,
  readRows,
  unusedYear,
} from './helpers';

afterAll(cleanUp);

describe('expense dates and amounts read from the database', () => {
  it('come back with the exact day and the exact cents', async () => {
    const year = await unusedYear();
    const period = await createPeriod('enero', 0, year);
    const category = await createCategory('dias');
    const expense = (date: string, amount: number) =>
      createExpense({
        periodId: period.id,
        categoryId: category.id,
        date,
        amount,
      });
    await expense(`${year}-01-01`, 100.4);
    await expense(`${year}-01-01`, 100.49);
    await expense(`${year}-01-31`, 1234567890.12);
    await expense(`${year}-12-31`, 0.01);

    const rows = await readRows(sql`
      SELECT to_char(date, 'YYYY-MM-DD') AS date,
        (SUM(amount) * 100)::bigint::text AS cents
      FROM expenses
      WHERE period_id = ${period.id}
      GROUP BY expenses.date
      ORDER BY expenses.date
    `);

    expect(rows).toEqual([
      { date: `${year}-01-01`, cents: '20089' },
      { date: `${year}-01-31`, cents: '123456789012' },
      { date: `${year}-12-31`, cents: '1' },
    ]);
  });
});
