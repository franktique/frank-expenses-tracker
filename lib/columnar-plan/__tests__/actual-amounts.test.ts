/**
 * @jest-environment node
 */
const mockSql = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

import {
  fetchActualSpendingByPaymentType,
  fetchBudgetsByPaymentType,
  fetchIncomesByDescription,
  fetchIncomeTotals,
} from '../actual-amounts';

const P1 = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const CAT = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

const lastCall = () => {
  const [strings, ...values] = mockSql.mock.calls[0] as [
    TemplateStringsArray,
    ...unknown[],
  ];
  return { text: strings.join('?'), values };
};

beforeEach(() => mockSql.mockReset());

describe('fetchActualSpendingByPaymentType', () => {
  it('clasifica credit como Crédito y el resto como Débito, sin pendientes ni transferencias', async () => {
    mockSql.mockResolvedValue([]);
    await fetchActualSpendingByPaymentType([P1]);
    const { text, values } = lastCall();
    expect(text).toContain(
      "CASE WHEN e.payment_method = 'credit' THEN 'credit' ELSE 'debit' END"
    );
    expect(text).toContain('(e.pending IS NULL OR e.pending = false)');
    expect(text).toContain('e.destination_fund_id IS NULL');
    expect(values).toEqual([[P1]]);
  });

  it('mapea las filas al resultado tipado', async () => {
    mockSql.mockResolvedValue([
      { period_id: P1, category_id: CAT, bucket: 'debit', amount: '50000.00' },
      { period_id: P1, category_id: CAT, bucket: 'credit', amount: '40000.00' },
    ]);
    expect(await fetchActualSpendingByPaymentType([P1])).toEqual([
      {
        periodId: P1,
        categoryId: CAT,
        paymentType: 'debit',
        amount: '50000.00',
      },
      {
        periodId: P1,
        categoryId: CAT,
        paymentType: 'credit',
        amount: '40000.00',
      },
    ]);
  });

  it('un bucket nulo o desconocido cae en Débito', async () => {
    mockSql.mockResolvedValue([
      { period_id: P1, category_id: CAT, bucket: null, amount: '10' },
      { period_id: P1, category_id: CAT, bucket: 'transfer', amount: '20' },
    ]);
    expect(await fetchActualSpendingByPaymentType([P1])).toEqual([
      { periodId: P1, categoryId: CAT, paymentType: 'debit', amount: '10' },
      { periodId: P1, categoryId: CAT, paymentType: 'debit', amount: '20' },
    ]);
  });

  it('sin periodos devuelve [] sin consultar', async () => {
    expect(await fetchActualSpendingByPaymentType([])).toEqual([]);
    expect(mockSql).not.toHaveBeenCalled();
  });
});

describe('fetchBudgetsByPaymentType', () => {
  it('usa el mismo CASE y no filtra por método de pago', async () => {
    mockSql.mockResolvedValue([
      { period_id: P1, category_id: CAT, bucket: 'credit', amount: '100000' },
    ]);
    const out = await fetchBudgetsByPaymentType([P1]);
    const { text } = lastCall();
    expect(text).toContain(
      "CASE WHEN b.payment_method = 'credit' THEN 'credit' ELSE 'debit' END"
    );
    expect(text).not.toMatch(/WHERE[^]*payment_method\s*=/);
    expect(out).toEqual([
      {
        periodId: P1,
        categoryId: CAT,
        paymentType: 'credit',
        amount: '100000',
      },
    ]);
  });

  it('sin periodos devuelve [] sin consultar', async () => {
    expect(await fetchBudgetsByPaymentType([])).toEqual([]);
    expect(mockSql).not.toHaveBeenCalled();
  });
});

describe('fetchIncomeTotals / fetchIncomesByDescription', () => {
  it('suma ingresos por periodo', async () => {
    mockSql.mockResolvedValue([{ period_id: P1, amount: '9800000.00' }]);
    expect(await fetchIncomeTotals([P1])).toEqual([
      { periodId: P1, amount: '9800000.00' },
    ]);
    expect(lastCall().values).toEqual([[P1]]);
  });

  it('sin periodos devuelve [] sin consultar', async () => {
    expect(await fetchIncomeTotals([])).toEqual([]);
    expect(mockSql).not.toHaveBeenCalled();
  });

  it('agrupa ingresos de un periodo por descripción', async () => {
    mockSql.mockResolvedValue([
      { name: 'Salario', amount: '8000000' },
      { name: 'Extra', amount: '500000' },
    ]);
    expect(await fetchIncomesByDescription(P1)).toEqual([
      { name: 'Salario', amount: '8000000' },
      { name: 'Extra', amount: '500000' },
    ]);
    expect(lastCall().values).toEqual([P1]);
  });
});
