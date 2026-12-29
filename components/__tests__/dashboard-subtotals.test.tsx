import { fireEvent, render, screen, within } from '@testing-library/react';
import { DashboardView } from '../dashboard-view';
import { formatCurrency } from '@/lib/utils';

const period = { id: '1', name: 'Diciembre' };
const budgetValue = {
  activePeriod: period,
  isLoading: false,
  error: null,
  isDbInitialized: true,
  dbConnectionError: false,
  connectionErrorDetails: null,
};
const authValue = {
  activePeriod: period,
  isLoadingActivePeriod: false,
  activePeriodError: null,
  retryActivePeriodLoading: jest.fn(),
};

jest.mock('@/lib/auth-context', () => ({ useAuth: () => authValue }));
jest.mock('@/context/budget-context', () => ({
  useBudget: () => budgetValue,
}));
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock('@/components/expense-form-dialog', () => ({
  ExpenseFormDialog: () => null,
}));
jest.mock('../dashboard-charts', () => ({
  CategoryExpensesChart: () => null,
  CumulativeExpensesChart: () => null,
  DailyExpensesChart: () => null,
}));

const category = (
  name: string,
  sort_order: number,
  [credit_budget, cash_debit_budget]: [number, number],
  [credit_amount, debit_amount, cash_amount]: [number, number, number]
) => {
  const expected_amount = credit_budget + cash_debit_budget;
  const total_amount = credit_amount + debit_amount + cash_amount;
  return {
    category_id: name,
    category_name: name,
    default_day: 1,
    sort_order,
    credit_budget,
    cash_debit_budget,
    expected_amount,
    total_amount,
    confirmed_amount: total_amount,
    pending_amount: 0,
    credit_amount,
    debit_amount,
    cash_amount,
    remaining: expected_amount - total_amount,
  };
};

const summary = [
  category('Arriendo', 1, [0, 500], [0, 400, 0]),
  category('Bus', 10, [10, 100], [5, 20, 30]),
  category('Mercado', 10, [40, 200], [15, 60, 300]),
  category('Ropa', 20, [70, 0], [0, 0, 0]),
];

const originalFetch = global.fetch;

const renderRows = async (budgetSummary: typeof summary) => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      activePeriod: period,
      totalIncome: 1000,
      totalExpenses: 0,
      unverified_expenses_count: 0,
      completedCategoryIds: [],
      budgetSummary,
    }),
  });
  render(<DashboardView />);
  await screen.findByText('TOTAL');
};

const rows = () =>
  within(screen.getByRole('table')).getAllByRole('row').slice(1, -1);
const labels = () =>
  rows().map((row) => within(row).getAllByRole('cell')[0].textContent);

describe('Dashboard subtotals by category order', () => {
  beforeEach(() => {
    localStorage.clear();
    jest.spyOn(console, 'log').mockImplementation(() => {});
  });
  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('closes a shared order with a subtotal and continues with the rest', async () => {
    await renderRows(summary);
    expect(labels()).toEqual([
      'Arriendo',
      'Bus',
      'Mercado',
      'Subtotal (orden 10)',
      'Ropa',
      'TOTAL',
    ]);
    const cells = within(rows()[3]).getAllByRole('cell');
    expect(cells.map((cell) => cell.textContent)).toEqual([
      'Subtotal (orden 10)',
      '',
      ...[50, 300, 430, 20, 80, 330, -80, 190].map(formatCurrency),
    ]);
  });

  it('marks only the rows of the group', async () => {
    await renderRows(summary);
    expect(
      rows().map((row) =>
        within(row).getAllByRole('cell')[0].classList.contains('border-l-4')
      )
    ).toEqual([false, true, true, true, false, false]);
  });

  it('has no subtotals while sorted by day and restores them after', async () => {
    await renderRows(summary);
    const header = screen.getByText('Día por Defecto');
    const plain = ['Arriendo', 'Bus', 'Mercado', 'Ropa', 'TOTAL'];
    fireEvent.click(header);
    expect(labels()).toEqual(plain);
    fireEvent.click(header);
    expect(labels()).toEqual(plain);
    fireEvent.click(header);
    expect(labels()).toHaveLength(6);
  });

  it('leaves categories with the default order ungrouped', async () => {
    await renderRows([
      ...summary,
      category('Salud', 50, [0, 10], [0, 0, 0]),
      category('Viajes', 50, [0, 30], [0, 10, 0]),
    ]);
    expect(labels()).toEqual([
      'Arriendo',
      'Bus',
      'Mercado',
      'Subtotal (orden 10)',
      'Ropa',
      'Salud',
      'Viajes',
      'TOTAL',
    ]);
  });

  it('has no subtotal when a filter leaves a single row of the group', async () => {
    await renderRows([...summary, category('Viajes', 20, [0, 30], [0, 10, 0])]);
    expect(labels()).toContain('Subtotal (orden 20)');
    fireEvent.click(screen.getByLabelText('Solo sin pagos'));
    expect(labels()).toEqual(['Ropa', 'TOTAL']);
  });
});
