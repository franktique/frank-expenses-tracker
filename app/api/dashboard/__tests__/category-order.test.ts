/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { GET } from '../route';
import { sql } from '@/lib/db';

jest.mock('@/lib/db', () => ({ sql: jest.fn() }));

const mockSql = sql as unknown as jest.Mock;

const row = (category_name: string, sort_order: number | null) => ({
  category_id: category_name,
  category_name,
  sort_order,
});

const getSummary = async (rows: ReturnType<typeof row>[], query = '') => {
  mockSql
    .mockResolvedValueOnce([{ id: 'p1', name: 'Diciembre', is_open: true }])
    .mockResolvedValueOnce([{ total_income: '0' }])
    .mockResolvedValueOnce([{ total_expenses: '0' }])
    .mockResolvedValueOnce(rows)
    .mockResolvedValueOnce([{ unverified_count: '0' }])
    .mockResolvedValueOnce([]);
  const res = await GET(new NextRequest(`http://t/api/dashboard${query}`));
  expect(res.status).toBe(200);
  const data = await res.json();
  return data.budgetSummary as { category_name: string; sort_order: number }[];
};

const getNames = async (...args: Parameters<typeof getSummary>) =>
  (await getSummary(...args)).map((item) => item.category_name);

describe('GET /api/dashboard category order', () => {
  beforeEach(() => {
    mockSql.mockReset();
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => jest.restoreAllMocks());

  it.each(['', '?fund_id=f1'])(
    'sorts by number and then by name (query %p)',
    async (query) => {
      const names = await getNames(
        [
          row('Arriendo', 50),
          row('Zapatos', 10),
          row('Mercado', 10),
          row('Bus', 50),
        ],
        query
      );
      expect(names).toEqual(['Mercado', 'Zapatos', 'Arriendo', 'Bus']);
      expect((mockSql.mock.calls[3][0] as string[]).join('')).toContain(
        "(to_jsonb(c)->>'sort_order')::int as sort_order"
      );
    }
  );

  it('is alphabetical when the column does not exist yet', async () => {
    expect(
      await getNames([row('Zapatos', null), row('Arriendo', null)])
    ).toEqual(['Arriendo', 'Zapatos']);
  });

  it('returns the order of each category, 50 when it has none', async () => {
    const summary = await getSummary([row('Bus', null), row('Mercado', 10)]);
    expect(
      summary.map(({ category_name, sort_order }) => [
        category_name,
        sort_order,
      ])
    ).toEqual([
      ['Mercado', 10],
      ['Bus', 50],
    ]);
  });
});
