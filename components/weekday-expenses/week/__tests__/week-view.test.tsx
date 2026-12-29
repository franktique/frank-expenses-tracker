import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { WeekView } from '@/components/weekday-expenses/week/week-view';
import { summaryResponse } from '@/lib/weekday-expenses/__tests__/fixtures';
import {
  installFetchDouble,
  type FetchDouble,
} from '@/lib/weekday-expenses/__tests__/fetch-double';
import { summaryUrl } from '@/lib/weekday-expenses/api-client';
import type { Measure, SummaryResponse } from '@/types/weekday-expenses';

const nb = (text: string) =>
  text.replace(/\$ /g, '$\u00a0').replace(/ %/g, '\u00a0%');

const periodIds = summaryResponse.periods.map((period) => period.id);
const url = summaryUrl(periodIds);
const totalPhrase = nb(
  'Lunes y viernes empatan como los días en que más gastaste: $ 90.000 en total'
);
const averagePhrase = nb(
  'El lunes es el día en que más gastas en promedio: $ 10.000 por lunes'
);

let server: FetchDouble;
beforeEach(() => {
  server = installFetchDouble();
});
afterEach(() => server.restore());

function renderView(measure: Measure = 'total', ids = periodIds) {
  const onOpenDetail = jest.fn();
  const view = render(
    <WeekView periodIds={ids} measure={measure} onOpenDetail={onOpenDetail} />
  );
  const update = (nextMeasure: Measure, nextIds = ids) =>
    view.rerender(
      <WeekView
        periodIds={nextIds}
        measure={nextMeasure}
        onOpenDetail={onOpenDetail}
      />
    );
  return { ...view, update, onOpenDetail };
}

// Exact match: the default text matcher turns non-breaking spaces into spaces.
const paragraph = (text: string) =>
  screen.queryByText(
    (_, element) => element?.tagName === 'P' && element.textContent === text
  );

const dayButtons = () =>
  screen.queryAllByRole('button', { name: /Ver gastos$/ });

describe('WeekView', () => {
  it('asks to choose a period, without days or request', () => {
    const { container } = renderView('total', []);

    expect(container.textContent).toBe('Elige al menos un periodo');
    expect(dayButtons()).toEqual([]);
    expect(server.calls).toEqual([]);
  });

  it('shows the loading and then phrase, days, notices and breakdown', async () => {
    renderView();

    expect(screen.getByRole('status')).toHaveTextContent('Cargando gastos…');
    expect(server.calls).toEqual([url]);

    await server.resolve(url, summaryResponse);

    const phrase = paragraph(totalPhrase) as HTMLElement;
    const days = dayButtons();
    const notices = screen.getByRole('button', { name: '2 avisos' });
    const breakdown = screen.getByRole('button', {
      name: 'Comparar por periodo',
    });
    const inOrder = [phrase, days[0], days[6], notices, breakdown];

    expect(days).toHaveLength(7);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    inOrder.slice(1).forEach((element, index) => {
      expect(
        inOrder[index].compareDocumentPosition(element) &
          Node.DOCUMENT_POSITION_FOLLOWING
      ).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    });
  });

  it('changes the measure without asking again', async () => {
    const user = userEvent.setup();
    const { update } = renderView();
    await server.resolve(url, summaryResponse);

    update('average');

    expect(paragraph(averagePhrase)).toBeInTheDocument();
    expect(paragraph(totalPhrase)).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '3 avisos' }));
    expect(screen.getAllByRole('listitem').slice(-3)).toHaveLength(3);
    expect(server.calls).toEqual([url]);
  });

  it('shows the message and seven days in zero without expenses', async () => {
    const empty: SummaryResponse = {
      ...summaryResponse,
      weekdays: summaryResponse.weekdays.map((day) => {
        const none = {
          count: 0,
          amountCents: 0,
          hasNegative: false,
          largest: null,
        };
        return { ...day, total: none, average: none };
      }),
    };
    renderView();

    await server.resolve(url, empty);

    expect(
      screen.getByText('No hay gastos confirmados en los periodos elegidos')
    ).toBeInTheDocument();
    expect(
      dayButtons().map((button) => button.getAttribute('aria-label'))
    ).toEqual(
      [
        'Lunes',
        'Martes',
        'Miércoles',
        'Jueves',
        'Viernes',
        'Sábado',
        'Domingo',
      ].map((name) => nb(`${name}, $ 0. Ver gastos`))
    );
  });

  it('never shows figures of a previous selection', async () => {
    const otherIds = periodIds.slice(0, 1);
    const otherUrl = summaryUrl(otherIds);
    const { update } = renderView();
    await server.resolve(url, summaryResponse);

    update('total', otherIds);

    expect(paragraph(totalPhrase)).not.toBeInTheDocument();
    expect(dayButtons()).toEqual([]);

    update('total', periodIds);
    update('total', otherIds);
    await server.resolve(url, summaryResponse);

    expect(paragraph(totalPhrase)).not.toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Cargando gastos…');
    expect(server.aborted).toEqual([otherUrl, url]);
  });

  it('offers to retry after a failure', async () => {
    const user = userEvent.setup();
    renderView();
    await server.fail(url, 500);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'No se pudieron cargar los gastos'
    );

    await user.click(screen.getByRole('button', { name: 'Reintentar' }));
    await server.resolve(url, summaryResponse);

    expect(server.calls).toEqual([url, url]);
    expect(paragraph(totalPhrase)).toBeInTheDocument();
  });

  it('opens the detail of a day in total', async () => {
    const user = userEvent.setup();
    const { onOpenDetail } = renderView();
    await server.resolve(url, summaryResponse);

    await user.click(dayButtons()[4]);

    expect(onOpenDetail.mock.calls).toEqual([
      [{ scope: 'weekday', weekday: 5, periodIds, measure: 'total' }],
    ]);
  });

  it('opens the detail of a day in average with its dates', async () => {
    const user = userEvent.setup();
    const { onOpenDetail } = renderView('average');
    await server.resolve(url, summaryResponse);

    await user.click(dayButtons()[0]);

    expect(onOpenDetail.mock.calls).toEqual([
      [
        {
          scope: 'weekday',
          weekday: 1,
          periodIds,
          measure: 'average',
          asOf: '2026-12-28',
          occurrences: 9,
        },
      ],
    ]);
  });
});

describe('WeekView with more periods than one query accepts', () => {
  const ids = (length: number) =>
    Array.from(
      { length },
      (_, i) =>
        `00000000-0000-4000-8000-${String(i).padStart(12, '0')}` as string
    );

  it('explains the limit instead of asking', () => {
    const { container } = renderView('total', ids(243));

    expect(container.textContent).toBe(
      'Elegiste 243 periodos y se pueden consultar 240 como máximo. Quita al menos 3.'
    );
    expect(server.calls).toEqual([]);
  });

  it('asks for exactly the limit', () => {
    renderView('total', ids(240));

    expect(server.calls).toEqual([summaryUrl(ids(240))]);
  });
});
