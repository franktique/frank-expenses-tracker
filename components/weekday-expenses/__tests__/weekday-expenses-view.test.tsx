import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AppSidebar } from '@/components/app-sidebar';
import { TabAwareSidebar } from '@/components/tabs/tab-aware-sidebar';
import { SidebarProvider } from '@/components/ui/sidebar';
import {
  WeekdayExpensesView,
  type WeekdayExpensesViewProps,
} from '@/components/weekday-expenses/weekday-expenses-view';
import {
  calendarResponse,
  itemsPages,
  periods,
  summaryResponse,
} from '@/lib/weekday-expenses/__tests__/fixtures';
import {
  installFetchDouble,
  type FetchDouble,
} from '@/lib/weekday-expenses/__tests__/fetch-double';
import {
  calendarUrl,
  itemsUrl,
  summaryUrl,
} from '@/lib/weekday-expenses/api-client';
import { EXCLUSION_STORAGE_KEY } from '@/lib/weekday-expenses/exclusion/storage';
import { getTabTitle } from '@/utils/tab-utils';

jest.mock('next/navigation', () => ({
  usePathname: () => '/dashboard/weekday-expenses',
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock('@/lib/auth-context', () => ({
  useAuth: () => ({ isAuthenticated: true }),
}));
jest.mock('@/components/theme-toggle', () => ({ ThemeToggle: () => null }));
jest.mock('@/components/logout-button', () => ({ LogoutButton: () => null }));
jest.mock('@/components/tabs/tab-context', () => ({
  useTabs: () => ({ tabs: [], addTab: jest.fn() }),
}));

const [, , august, september, december] = periods;
const today = '2026-12-28';

let api: FetchDouble;
beforeEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
  api = installFetchDouble();
});
afterEach(() => api.restore());

const renderView = (props: Partial<WeekdayExpensesViewProps> = {}) => {
  const initial: WeekdayExpensesViewProps = {
    periods,
    activePeriodId: august.id,
    periodsReady: true,
    today,
    categories: [],
    ...props,
  };
  const view = render(<WeekdayExpensesView {...initial} />);
  return {
    ...view,
    update: (next: Partial<WeekdayExpensesViewProps>) =>
      view.rerender(<WeekdayExpensesView {...initial} {...next} />),
  };
};

// `hidden` reaches the controls behind an open dialog.
const radio = (name: string) =>
  screen.getByRole('radio', { name, hidden: true });
const friday = () => screen.getByRole('button', { name: /^Viernes,/ });

const fridayRequest = {
  scope: 'weekday' as const,
  weekday: 5 as const,
  periodIds: [august.id],
  measure: 'total' as const,
};

const openFriday = async () => {
  await api.resolve(summaryUrl([august.id]), summaryResponse);
  fireEvent.click(friday());
  await api.resolve(itemsUrl(fridayRequest, 0), itemsPages[0]);
  expect(screen.getByRole('dialog')).toBeInTheDocument();
};

describe('WeekdayExpensesView', () => {
  it('opens with the active period in the seven days', () => {
    const { container } = renderView();

    expect(container.firstElementChild).toHaveAttribute('lang', 'es');
    // Wide enough for the comparison by period, never wider than the screen.
    expect(container.firstElementChild).toHaveClass('w-[60rem]', 'max-w-full');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Gastos por día de la semana'
    );
    expect(
      screen.getByText('Gasto real confirmado, no presupuesto')
    ).toBeInTheDocument();
    expect(radio('7 días')).toHaveAttribute('aria-checked', 'true');
    expect(radio('Total')).toHaveAttribute('aria-checked', 'true');
    expect(
      screen.getByRole('button', { name: 'Agosto 2026' })
    ).toBeInTheDocument();
    expect(api.calls).toEqual([summaryUrl([august.id])]);
  });

  it('shows no view until the periods are loaded', () => {
    renderView({ periods: [], activePeriodId: null, periodsReady: false });

    expect(screen.queryByRole('radio')).not.toBeInTheDocument();
    expect(
      screen.queryByText('Aún no hay periodos creados')
    ).not.toBeInTheDocument();
    expect(api.calls).toEqual([]);
  });

  it('keeps the selection and the measure across views', async () => {
    const user = userEvent.setup();
    renderView();
    await user.click(radio('Promedio'));
    await user.click(screen.getByRole('button', { name: 'Agosto 2026' }));
    await user.click(screen.getByRole('checkbox', { name: 'Septiembre 2026' }));
    await user.keyboard('{Escape}');

    await user.click(radio('Calendario'));

    expect(screen.queryByRole('radio', { name: 'Total' })).toBeNull();
    expect(screen.queryByRole('button', { name: '2 periodos' })).toBeNull();
    expect(
      screen.getByRole('heading', { name: 'Septiembre de 2026' })
    ).toBeInTheDocument();

    await user.click(radio('7 días'));

    expect(radio('Promedio')).toHaveAttribute('aria-checked', 'true');
    expect(
      screen.getByRole('button', { name: '2 periodos' })
    ).toBeInTheDocument();
    expect(api.calls[api.calls.length - 1]).toBe(
      summaryUrl([august.id, september.id])
    );
  });

  it('keeps the active item when it is pressed again', async () => {
    const user = userEvent.setup();
    renderView();

    await user.click(radio('7 días'));
    await user.click(radio('Total'));

    expect(radio('7 días')).toHaveAttribute('aria-checked', 'true');
    expect(radio('Total')).toHaveAttribute('aria-checked', 'true');
  });

  it('follows a change of the active period', () => {
    const { update } = renderView();

    update({ activePeriodId: december.id });

    expect(
      screen.getByRole('button', { name: 'Diciembre 2026' })
    ).toBeInTheDocument();
    expect(api.calls).toEqual([
      summaryUrl([august.id]),
      summaryUrl([december.id]),
    ]);
  });

  it.each([
    ['the measure', 'Promedio'],
    ['the view', 'Calendario'],
  ])('closes the detail when %s changes', async (_, control) => {
    renderView();
    await openFriday();

    fireEvent.click(radio(control));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('closes the detail when the periods change, and it stays closed', async () => {
    const { update } = renderView();
    await openFriday();

    update({ activePeriodId: december.id });
    update({ activePeriodId: august.id });

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('closes the detail when the month changes', async () => {
    renderView();
    fireEvent.click(radio('Calendario'));
    await api.resolve(calendarUrl('2026-08'), calendarResponse);
    fireEvent.click(
      screen.getByRole('button', { name: /, 3 de agosto de 2026/ })
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Mes anterior'));

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the detail open when the same periods arrive again', async () => {
    const { update } = renderView();
    await openFriday();

    update({ periods: periods.map((period) => ({ ...period })) });

    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  // `fireEvent.click` leaves the focus where it was, as Safari does.
  it('gives the focus back to a day opened with the mouse', async () => {
    const user = userEvent.setup();
    renderView();
    await openFriday();

    await user.keyboard('{Escape}');

    expect(friday()).toHaveFocus();
  });

  it('gives the focus back to a date opened with the mouse', async () => {
    const user = userEvent.setup();
    renderView();
    fireEvent.click(radio('Calendario'));
    await api.resolve(calendarUrl('2026-08'), calendarResponse);
    const date = () =>
      screen.getByRole('button', { name: /, 3 de agosto de 2026/ });
    fireEvent.click(date());

    await user.keyboard('{Escape}');

    expect(date()).toHaveFocus();
  });

  it('explains the limit after choosing more periods than allowed', async () => {
    const user = userEvent.setup();
    const many = Array.from({ length: 241 }, (_, i) => ({
      id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
      name: `Periodo ${i}`,
      month: i % 12,
      year: 2000 + Math.floor(i / 12),
    }));
    renderView({ periods: many, activePeriodId: many[0].id });
    await user.click(screen.getByRole('button', { name: 'Periodo 0' }));

    await user.click(screen.getByRole('button', { name: 'Elegir todos' }));

    expect(screen.getByRole('status', { hidden: true })).toHaveTextContent(
      'Elegiste 241 periodos y se pueden consultar 240 como máximo. Quita al menos 1.'
    );
    expect(api.calls).toEqual([summaryUrl([many[0].id])]);
  });

  it('says there are no periods, and the calendar shows this month', () => {
    renderView({ periods: [], activePeriodId: null });

    expect(screen.getByText('Aún no hay periodos creados')).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Total' })).toBeNull();
    expect(api.calls).toEqual([]);

    fireEvent.click(radio('Calendario'));

    expect(
      screen.getByRole('heading', { name: 'Diciembre de 2026' })
    ).toBeInTheDocument();
    expect(api.calls).toEqual([calendarUrl('2026-12')]);
  });
});

describe('WeekdayExpensesView with excluded categories', () => {
  const rent = { id: 'aaaaaaaa-0000-4000-8000-000000000001', name: 'Arriendo' };
  const food = { id: 'aaaaaaaa-0000-4000-8000-000000000002', name: 'Comida' };
  const categories = [food, rent];
  const gone = 'aaaaaaaa-0000-4000-8000-000000000009';

  const store = (ids: string[]) =>
    window.localStorage.setItem(
      EXCLUSION_STORAGE_KEY,
      JSON.stringify({ version: 1, categoryIds: ids })
    );
  const stored = () =>
    JSON.parse(window.localStorage.getItem(EXCLUSION_STORAGE_KEY) as string);

  it('asks without the stored exclusions that still exist from the start', () => {
    store([rent.id, gone]);

    renderView({ categories });

    expect(api.calls).toEqual([summaryUrl([august.id], [rent.id])]);
    expect(
      screen.getByRole('button', { name: '1 categoría excluida' })
    ).toBeInTheDocument();
  });

  it('excludes, remembers it and includes everything again', async () => {
    const user = userEvent.setup();
    const { unmount } = renderView({ categories });

    await user.click(
      screen.getByRole('button', { name: 'Excluir categorías' })
    );
    await user.click(screen.getByRole('checkbox', { name: 'Arriendo' }));

    expect(stored()).toEqual({ version: 1, categoryIds: [rent.id] });
    expect(api.calls[api.calls.length - 1]).toBe(
      summaryUrl([august.id], [rent.id])
    );

    unmount();
    renderView({ categories });
    expect(api.calls[api.calls.length - 1]).toBe(
      summaryUrl([august.id], [rent.id])
    );

    await user.click(
      screen.getByRole('button', { name: '1 categoría excluida' })
    );
    await user.click(screen.getByRole('button', { name: 'Incluir todas' }));

    expect(stored()).toEqual({ version: 1, categoryIds: [] });
    expect(api.calls[api.calls.length - 1]).toBe(summaryUrl([august.id]));
  });

  it('applies the exclusions to the detail and the calendar', async () => {
    store([rent.id]);
    renderView({ categories });
    await api.resolve(summaryUrl([august.id], [rent.id]), summaryResponse);

    fireEvent.click(friday());

    expect(api.calls[api.calls.length - 1]).toBe(
      itemsUrl({ ...fridayRequest, excludedCategoryIds: [rent.id] }, 0)
    );

    fireEvent.click(radio('Calendario'));

    expect(api.calls[api.calls.length - 1]).toBe(
      calendarUrl('2026-08', [rent.id])
    );
  });

  it('follows the exclusions chosen in another tab', () => {
    renderView({ categories });

    act(() => {
      store([food.id]);
      window.dispatchEvent(
        new StorageEvent('storage', { key: EXCLUSION_STORAGE_KEY })
      );
    });

    expect(api.calls).toEqual([
      summaryUrl([august.id]),
      summaryUrl([august.id], [food.id]),
    ]);
  });
});

describe('where the view is reached from', () => {
  const path = '/dashboard/weekday-expenses';
  const name = 'Gastos por día de la semana';

  beforeAll(() => {
    window.matchMedia = jest.fn().mockReturnValue({
      matches: false,
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
    });
  });

  it.each([
    ['sidebar', AppSidebar],
    ['tab sidebar', TabAwareSidebar],
  ])('is an option of the %s', (_, Sidebar) => {
    render(
      <SidebarProvider>
        <Sidebar />
      </SidebarProvider>
    );

    expect(screen.getByRole('link', { name })).toHaveAttribute('href', path);
  });

  it('names its tab', () => {
    expect(getTabTitle(path)).toBe(name);
  });
});
