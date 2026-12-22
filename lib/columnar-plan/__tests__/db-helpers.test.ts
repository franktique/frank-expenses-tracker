/**
 * @jest-environment node
 */
import { parsePlanId } from '../api-errors';

const mockSql = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

import { bumpRevision, loadPlanDetail, mapRowRecord } from '../db';

const PLAN_ID = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b';

describe('bumpRevision', () => {
  beforeEach(() => mockSql.mockReset());

  it('marca conflict=true cuando baseRevision difiere de la revisión previa', async () => {
    mockSql.mockResolvedValueOnce([{ revision: 8, previous_revision: 7 }]);
    const result = await bumpRevision(PLAN_ID, 5);
    expect(result).toEqual({ revision: 8, conflict: true });
  });

  it('marca conflict=false cuando baseRevision coincide', async () => {
    mockSql.mockResolvedValueOnce([{ revision: 8, previous_revision: 7 }]);
    const result = await bumpRevision(PLAN_ID, 7);
    expect(result).toEqual({ revision: 8, conflict: false });
  });

  it('devuelve null si el plan no existe', async () => {
    mockSql.mockResolvedValueOnce([]);
    expect(await bumpRevision(PLAN_ID, 0)).toBeNull();
  });
});

describe('loadPlanDetail', () => {
  beforeEach(() => mockSql.mockReset());

  it('devuelve paymentType en cada celda', async () => {
    const ROW = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    mockSql.mockImplementation((strings: TemplateStringsArray) => {
      const text = strings.join('?');
      if (text.includes('FROM columnar_plans')) {
        return Promise.resolve([
          {
            id: PLAN_ID,
            name: 'P',
            start_month_key: 24324,
            month_count: 12,
            initial_balance: '0.00',
            view_state: { paymentView: 'total' },
            revision: 3,
            updated_at: new Date('2026-12-08T00:00:00Z'),
          },
        ]);
      }
      if (text.includes('FROM columnar_plan_cells')) {
        return Promise.resolve([
          {
            row_id: ROW,
            month_key: 24324,
            payment_type: 'debit',
            amount: '10.00',
          },
          {
            row_id: ROW,
            month_key: 24324,
            payment_type: 'credit',
            amount: '4.50',
          },
        ]);
      }
      return Promise.resolve([]);
    });
    const detail = await loadPlanDetail(PLAN_ID);
    expect(detail).toEqual({
      plan: {
        id: PLAN_ID,
        name: 'P',
        startMonthKey: 24324,
        monthCount: 12,
        initialBalance: '0.00',
        viewState: { paymentView: 'total' },
        revision: 3,
        updatedAt: '2026-12-08T00:00:00.000Z',
      },
      subgroups: [],
      rows: [],
      cells: [
        { rowId: ROW, monthKey: 24324, paymentType: 'debit', amount: '10.00' },
        { rowId: ROW, monthKey: 24324, paymentType: 'credit', amount: '4.50' },
      ],
    });
  });
});

describe('mapRowRecord', () => {
  const record = {
    id: 'r1',
    section: 'saving',
    name: 'Fondo',
    category_id: null,
    subgroup_id: null,
    display_order: 2,
    is_hidden: false,
    initial_balance: '1500.00',
  };
  const mapped = {
    id: 'r1',
    section: 'saving',
    name: 'Fondo',
    categoryId: null,
    categoryDeleted: false,
    subgroupId: null,
    displayOrder: 2,
    isHidden: false,
  };

  it('incluye el saldo inicial solo en filas de ahorro', () => {
    expect(mapRowRecord(record)).toEqual({
      ...mapped,
      initialBalance: '1500.00',
    });
    expect(mapRowRecord({ ...record, section: 'income' })).toStrictEqual({
      ...mapped,
      section: 'income',
    });
  });
});

describe('parsePlanId', () => {
  it('rechaza un no-UUID con 404 PLAN_NOT_FOUND', async () => {
    const parsed = parsePlanId('no-es-uuid');
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.response.status).toBe(404);
      expect((await parsed.response.json()).code).toBe('PLAN_NOT_FOUND');
    }
  });

  it('acepta un UUID válido', () => {
    expect(parsePlanId(PLAN_ID)).toEqual({ ok: true, id: PLAN_ID });
  });
});
