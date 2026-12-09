import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom';
import { DashboardView } from '../dashboard-view';

const period = { id: '1', name: 'Test Period' };
const budgetValue = {
  activePeriod: period,
  funds: [],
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
const mockToast = jest.fn();

jest.mock('@/lib/auth-context', () => ({ useAuth: () => authValue }));
jest.mock('@/context/budget-context', () => ({
  useBudget: () => budgetValue,
}));
jest.mock('next/navigation', () => ({
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock('@/components/ui/use-toast', () => ({
  useToast: () => ({ toast: mockToast }),
}));
jest.mock('@/components/expense-form-dialog', () => ({
  ExpenseFormDialog: () => null,
}));
jest.mock('../dashboard-charts', () => ({
  CategoryExpensesChart: () => <div />,
  CumulativeExpensesChart: () => <div />,
  DailyExpensesChart: () => <div />,
}));

let dashboard: any = {
  activePeriod: period,
  totalIncome: 1000000,
  totalExpenses: 430000,
  unverified_expenses_count: 0,
  completedCategoryIds: [],
  budgetSummary: [
    {
      category_id: '1',
      category_name: 'Arriendo',
      credit_budget: 0,
      cash_debit_budget: 500000,
      expected_amount: 500000,
      total_amount: 430000,
      confirmed_amount: 430000,
      pending_amount: 0,
      credit_amount: 0,
      debit_amount: 130000,
      cash_amount: 300000,
      remaining: 70000,
    },
  ],
};

let putResponse: () => Promise<{ ok: boolean; json: () => Promise<unknown> }>;

const baseDashboard = JSON.parse(JSON.stringify(dashboard));

beforeEach(() => {
  dashboard = JSON.parse(JSON.stringify(baseDashboard));
  mockToast.mockClear();
  putResponse = () => Promise.resolve({ ok: true, json: async () => ({}) });
  global.fetch = jest.fn((url: string, init?: RequestInit) => {
    if (init?.method === 'PUT') return putResponse();
    return Promise.resolve({ ok: true, json: async () => dashboard });
  }) as jest.Mock;
});

const kpiText = () =>
  screen.getByText(/Obligaciones:/).textContent?.replace(/\s/g, ' ') ?? '';

describe('Dashboard payment completion', () => {
  it('renders a checkbox per row and updates the KPI on mark/unmark', async () => {
    render(<DashboardView />);
    const box = await screen.findByRole('checkbox', {
      name: 'Marcar pago completado',
    });
    expect(kpiText()).toMatch(/500\.000/);

    fireEvent.click(box);
    await waitFor(() => expect(kpiText()).toMatch(/430\.000/));
    expect(
      screen.getByRole('checkbox', { name: 'Desmarcar pago completado' })
    ).toBeChecked();

    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Desmarcar pago completado' })
    );
    await waitFor(() => expect(kpiText()).toMatch(/500\.000/));
  });

  it('reverts checkbox and KPI and shows a toast when the PUT fails', async () => {
    putResponse = () =>
      Promise.resolve({ ok: false, json: async () => ({ error: 'boom' }) });
    render(<DashboardView />);
    fireEvent.click(
      await screen.findByRole('checkbox', { name: 'Marcar pago completado' })
    );
    await waitFor(() => expect(mockToast).toHaveBeenCalled());
    expect(
      screen.getByRole('checkbox', { name: 'Marcar pago completado' })
    ).not.toBeChecked();
    expect(kpiText()).toMatch(/500\.000/);
  });

  const nameCell = (name: string) => screen.getByText(name).closest('td')!;

  it('paints the row green on mark and restores the previous class on unmark', async () => {
    render(<DashboardView />);
    const box = await screen.findByRole('checkbox', {
      name: 'Marcar pago completado',
    });
    expect(nameCell('Arriendo').className).not.toMatch(/bg-green-100/);

    fireEvent.click(box);
    await waitFor(() =>
      expect(nameCell('Arriendo').className).toMatch(/bg-green-100/)
    );

    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Desmarcar pago completado' })
    );
    await waitFor(() =>
      expect(nameCell('Arriendo').className).not.toMatch(/bg-green-100/)
    );
  });

  it('shows the pending indicator with tooltip only when marked and pending', async () => {
    dashboard.budgetSummary[0].pending_amount = 20000;
    render(<DashboardView />);
    const box = await screen.findByRole('checkbox', {
      name: 'Marcar pago completado',
    });
    expect(screen.queryByTestId('pending-indicator')).toBeNull();
    expect(nameCell('Arriendo').className).toMatch(/bg-purple-200/);

    fireEvent.click(box);
    const icon = await screen.findByTestId('pending-indicator');
    expect(nameCell('Arriendo').className).toMatch(/bg-green-100/);

    fireEvent.focus(icon);
    await waitFor(() =>
      expect(
        screen.getAllByText(/Tiene gastos pendientes por/).length
      ).toBeGreaterThan(0)
    );
  });

  it('hides a marked category without expenses under "Solo sin pagos" and restores it on unmark', async () => {
    dashboard.budgetSummary = [
      {
        ...dashboard.budgetSummary[0],
        total_amount: 0,
        confirmed_amount: 0,
        debit_amount: 0,
        cash_amount: 0,
        remaining: 500000,
      },
    ];
    render(<DashboardView />);
    const box = await screen.findByRole('checkbox', {
      name: 'Marcar pago completado',
    });
    fireEvent.click(screen.getByLabelText('Solo sin pagos'));
    expect(screen.getByText('Arriendo')).toBeInTheDocument();

    fireEvent.click(box);
    await waitFor(() => expect(screen.queryByText('Arriendo')).toBeNull());

    fireEvent.click(screen.getByLabelText('Solo sin pagos'));
    fireEvent.click(
      await screen.findByRole('checkbox', { name: 'Desmarcar pago completado' })
    );
    fireEvent.click(screen.getByLabelText('Solo sin pagos'));
    await waitFor(() =>
      expect(screen.getByText('Arriendo')).toBeInTheDocument()
    );
  });
});
