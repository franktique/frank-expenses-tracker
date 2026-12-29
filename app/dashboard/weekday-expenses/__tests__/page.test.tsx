import { fireEvent, render, screen } from '@testing-library/react';
import WeekdayExpensesPage from '@/app/dashboard/weekday-expenses/page';
import { reloadPage } from '@/app/dashboard/weekday-expenses/reload-page';
import { periods } from '@/lib/weekday-expenses/__tests__/fixtures';

const mockBudget = jest.fn();
const mockView = jest.fn();

jest.mock('@/context/budget-context', () => ({
  useBudget: () => mockBudget(),
}));
jest.mock('@/components/weekday-expenses/weekday-expenses-view', () => ({
  WeekdayExpensesView: (props: unknown) => {
    mockView(props);
    return <p>Vista</p>;
  },
}));
jest.mock('@/app/dashboard/weekday-expenses/reload-page', () => ({
  reloadPage: jest.fn(),
}));

const [, , august] = periods;
const refreshData = jest.fn();

const budget = (overrides: Record<string, unknown> = {}) =>
  mockBudget.mockReturnValue({
    periods: periods.map((period) => ({
      ...period,
      is_open: false,
      isOpen: false,
    })),
    activePeriod: { ...august, is_open: true, isOpen: true },
    categories: [{ id: 'c1', name: 'Hogar', tipo_gasto: 'F' }],
    dataLoaded: true,
    isLoading: false,
    error: null,
    isDbInitialized: true,
    refreshData,
    ...overrides,
  });

const retry = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: new Date('2026-12-29T04:59:00Z') });
});
afterEach(() => jest.useRealTimers());

describe('weekday expenses page', () => {
  it('hands the view the periods, the active one and today in Colombia', () => {
    budget();

    render(<WeekdayExpensesPage />);

    expect(mockView.mock.calls[0][0]).toEqual({
      periods,
      activePeriodId: august.id,
      periodsReady: true,
      today: '2026-12-28',
      categories: [{ id: 'c1', name: 'Hogar' }],
    });
  });

  it('hands no active period when there is none', () => {
    budget({ activePeriod: null });

    render(<WeekdayExpensesPage />);

    expect(mockView.mock.calls[0][0]).toEqual({
      periods,
      activePeriodId: null,
      periodsReady: true,
      today: '2026-12-28',
      categories: [{ id: 'c1', name: 'Hogar' }],
    });
  });

  it('keeps the view when another operation failed', () => {
    budget({ error: 'Error adding expense' });

    render(<WeekdayExpensesPage />);

    expect(screen.getByText('Vista')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('shows the loading of the periods', () => {
    budget({ dataLoaded: false, isLoading: true });

    render(<WeekdayExpensesPage />);

    expect(screen.getByRole('status')).toHaveTextContent('Cargando gastos…');
    expect(screen.queryByText('Vista')).not.toBeInTheDocument();
  });

  it('retries by refreshing when the database is initialised', () => {
    budget({ dataLoaded: false });
    render(<WeekdayExpensesPage />);

    retry();

    expect(refreshData.mock.calls).toEqual([[]]);
    expect(reloadPage).not.toHaveBeenCalled();
  });

  it('retries by reloading the page without an initialised database', () => {
    budget({ dataLoaded: false, isDbInitialized: false });
    render(<WeekdayExpensesPage />);

    retry();

    expect(jest.mocked(reloadPage).mock.calls).toEqual([[]]);
    expect(refreshData).not.toHaveBeenCalled();
  });
});
