import { fireEvent, render, screen } from '@testing-library/react';
import { CalendarView } from '@/components/weekday-expenses/calendar/calendar-view';
import { calendarResponse } from '@/lib/weekday-expenses/__tests__/fixtures';
import {
  installFetchDouble,
  type FetchDouble,
} from '@/lib/weekday-expenses/__tests__/fetch-double';
import type { CalendarResponse } from '@/types/weekday-expenses';

const url = (month: string) =>
  `/api/dashboard/weekday-expenses/calendar?month=${month}`;

/** Money uses a non-breaking space. */
const plain = (text: string | null) => (text ?? '').replace(/\u00a0/g, ' ');

const quiet = { count: 0, amountCents: 0 };

const july: CalendarResponse = {
  month: '2026-07',
  days: [{ date: '2026-07-07', amountCents: 1000000, count: 1 }],
  notices: { transfers: quiet, excluded: quiet, otherMonthPeriod: quiet },
};

const augustPhrase =
  'En agosto de 2026, lunes y viernes empatan como los días en que más gastaste: $ 140.000 en total';
const julyPhrase =
  'En julio de 2026, el martes es el día en que más gastaste: $ 10.000 en total';

let api: FetchDouble;
beforeEach(() => {
  api = installFetchDouble();
});
afterEach(() => api.restore());

const renderView = (month = '2026-08') => {
  const onMonthChange = jest.fn();
  const onOpenDetail = jest.fn();
  const element = (current: string) => (
    <CalendarView
      month={current}
      onMonthChange={onMonthChange}
      onOpenDetail={onOpenDetail}
    />
  );
  const view = render(element(month));
  return {
    ...view,
    onMonthChange,
    onOpenDetail,
    show: (next: string) => view.rerender(element(next)),
  };
};

const phrase = () => plain(screen.getByTestId('calendar-phrase').textContent);

describe('CalendarView', () => {
  it('names the month and asks for it', () => {
    renderView();

    expect(
      screen.getByRole('heading', { name: 'Agosto de 2026' })
    ).toBeVisible();
    expect(screen.getByRole('status')).toHaveTextContent('Cargando gastos…');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(api.calls).toEqual([url('2026-08')]);
  });

  it('asks the parent for the previous and next month', () => {
    const { onMonthChange } = renderView('2026-01');

    fireEvent.click(screen.getByRole('button', { name: 'Mes anterior' }));
    fireEvent.click(screen.getByRole('button', { name: 'Mes siguiente' }));

    expect(onMonthChange.mock.calls).toEqual([['2025-12'], ['2026-02']]);
  });

  it('shows the phrase, the grid and then the notices', async () => {
    renderView();

    await api.resolve(url('2026-08'), calendarResponse);

    expect(phrase()).toEqual(augustPhrase);
    const table = screen.getByRole('table');
    const notices = screen.getByRole('button', { name: '2 avisos' });
    const follows = Node.DOCUMENT_POSITION_FOLLOWING;
    expect(
      screen.getByTestId('calendar-phrase').compareDocumentPosition(table) &
        follows
    ).toEqual(follows);
    expect(table.compareDocumentPosition(notices) & follows).toEqual(follows);

    fireEvent.click(notices);
    expect(
      screen.getAllByRole('listitem').map((li) => plain(li.textContent))
    ).toEqual([
      'Se excluyó 1 transferencia entre fondos por $ 20.000.',
      '1 gasto del mes por $ 50.000 pertenece a un periodo de otro mes.',
    ]);
  });

  it('has no notices block when there is nothing to report', async () => {
    renderView('2026-07');

    await api.resolve(url('2026-07'), july);

    expect(screen.queryByText(/avisos|Se excluy|periodo/)).toEqual(null);
  });

  it('has neither a period selector nor a measure', async () => {
    renderView('2026-07');

    await api.resolve(url('2026-07'), july);

    expect(screen.queryByText(/Promedio|Elegir todos/)).toEqual(null);
    expect(screen.queryByRole('radio')).toEqual(null);
    expect(screen.queryByRole('checkbox')).toEqual(null);
  });

  it('opens the detail of a date', async () => {
    const { onOpenDetail } = renderView();
    await api.resolve(url('2026-08'), calendarResponse);

    fireEvent.click(
      screen.getByRole('button', { name: /, 31 de agosto de 2026$/ })
    );

    expect(onOpenDetail.mock.calls).toEqual([
      [{ scope: 'date', date: '2026-08-31' }],
    ]);
  });

  it('offers to retry after an error', async () => {
    renderView();
    await api.fail(url('2026-08'), 500);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'No se pudieron cargar los gastos'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Reintentar' }));
    expect(api.calls).toEqual([url('2026-08'), url('2026-08')]);

    await api.resolve(url('2026-08'), calendarResponse);
    expect(phrase()).toEqual(augustPhrase);
  });

  it('drops the figures of the previous month while loading', async () => {
    const { show } = renderView();
    await api.resolve(url('2026-08'), calendarResponse);

    show('2026-07');

    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.queryByTestId('calendar-phrase')).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Cargando gastos…');
  });

  it('keeps the current month when answers arrive out of order', async () => {
    const { show } = renderView('2026-09');
    show('2026-08');
    show('2026-07');

    await api.resolve(url('2026-07'), july);
    await api.resolve(url('2026-08'), calendarResponse);

    expect(phrase()).toEqual(julyPhrase);
    expect(api.aborted).toEqual([url('2026-09'), url('2026-08')]);
  });
});

describe('CalendarView at the months that can be queried', () => {
  const button = (name: string) => screen.getByRole('button', { name });

  it.each([
    ['2000-01', 'Mes anterior', 'Mes siguiente', '2000-02'],
    ['9998-12', 'Mes siguiente', 'Mes anterior', '9998-11'],
  ])('does not leave %s', (month, blocked, open, next) => {
    const { onMonthChange } = renderView(month);

    fireEvent.click(button(blocked));
    fireEvent.click(button(open));

    expect(button(blocked)).toHaveAttribute('aria-disabled', 'true');
    expect(button(open)).toHaveAttribute('aria-disabled', 'false');
    expect(onMonthChange.mock.calls).toEqual([[next]]);
  });

  it.each([
    ['1999-05', '2000-01', 'Enero de 2000'],
    ['10000-01', '9998-12', 'Diciembre de 9998'],
  ])('shows the nearest one instead of %s', (month, shown, name) => {
    renderView(month);

    expect(screen.getByRole('heading', { name })).toBeVisible();
    expect(api.calls).toEqual([url(shown)]);
  });
});
