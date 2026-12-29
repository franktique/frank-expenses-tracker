import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { MonthGrid } from '@/components/weekday-expenses/calendar/month-grid';
import { buildMonthGrid } from '@/lib/weekday-expenses/calendar/grid';
import { calendarResponse } from '@/lib/weekday-expenses/__tests__/fixtures';

/** Money uses a non-breaking space. */
const plain = (text: string | null) => (text ?? '').replace(/\u00a0/g, ' ');

const grid = buildMonthGrid(calendarResponse.month, calendarResponse.days);

const renderGrid = () => {
  const onSelectDate = jest.fn();
  const view = render(<MonthGrid grid={grid} onSelectDate={onSelectDate} />);
  return { ...view, onSelectDate };
};

const names = (buttons: HTMLElement[]) =>
  buttons.map((button) => plain(button.getAttribute('aria-label')));

const dateButtons = () => screen.getAllByRole('button', { name: / de 2026/ });

const dateButton = (day: number) =>
  screen.getByRole('button', {
    name: new RegExp(`, ${day} de agosto de 2026`),
  });

const columnButtons = () =>
  screen.getAllByRole('button', { name: /, total de los / });

/** Stands for the media query of the 640 px breakpoint. */
function setViewport(wide: boolean) {
  const listeners = new Set<() => void>();
  const query = {
    matches: wide,
    addEventListener: (_: string, listener: () => void) =>
      listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) =>
      listeners.delete(listener),
  };
  const matchMedia = jest.fn(() => query);
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: matchMedia,
  });
  return {
    matchMedia,
    listeners,
    resize(next: boolean) {
      query.matches = next;
      act(() => listeners.forEach((listener) => listener()));
    },
  };
}

afterEach(() => {
  delete (window as { matchMedia?: unknown }).matchMedia;
});

/** What an automatic review compares: words without punctuation or case. */
const words = (text: string | null) =>
  plain(text)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** The text on screen of a cell, in the order it is read. */
const onScreen = (button: HTMLElement, width: 'narrow' | 'wide') => {
  const copy = button.cloneNode(true) as HTMLElement;
  const other = width === 'narrow' ? 'wide' : 'narrow';
  copy
    .querySelectorAll(`[data-probe], [data-amount="${other}"]`)
    .forEach((node) => node.remove());
  return words(copy.textContent);
};

/** What a cell shows below 640 px and from 640 px. */
const shown = (button: HTMLElement) => ({
  narrow: plain(button.querySelector('[data-amount="narrow"]')!.textContent),
  wide: plain(button.querySelector('[data-amount="wide"]')!.textContent),
});

describe('MonthGrid', () => {
  it('is a table with the seven weekdays from Monday to Sunday', () => {
    renderGrid();

    const table = screen.getByRole('table', {
      name: 'Calendario de agosto de 2026',
    });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((th) => th.querySelector('.sr-only')!.textContent)
    ).toEqual([
      'lunes',
      'martes',
      'miércoles',
      'jueves',
      'viernes',
      'sábado',
      'domingo',
    ]);
  });

  it('names every date with what it shows, then the full date', () => {
    renderGrid();
    const amounts: Record<number, string> = {
      3: '$ 40.000',
      7: '$ 60.000',
      10: '$ 50.000',
      14: '$ 80.000',
      19: '-$ 5.000',
      31: '$ 50.000',
    };

    expect(names(dateButtons())).toEqual(
      Array.from(
        { length: 31 },
        (_, i) =>
          `${i + 1} ${amounts[i + 1] ?? '$ 0'}, ${i + 1} de agosto de 2026`
      )
    );
  });

  it('selects a date, also one without expenses', () => {
    const { onSelectDate } = renderGrid();

    fireEvent.click(dateButton(31));
    fireEvent.click(dateButton(2));

    expect(onSelectDate.mock.calls).toEqual([['2026-08-31'], ['2026-08-02']]);
  });

  it('tints each date in proportion to the largest one, up to half', () => {
    renderGrid();
    const opacity = (day: number) =>
      dateButton(day).querySelector<HTMLElement>('.bg-primary')!.style.opacity;

    expect([14, 7, 10, 3, 19, 2].map(opacity)).toEqual([
      '0.5',
      '0.375',
      '0.3125',
      '0.25',
      '0',
      '0',
    ]);
  });

  it('keeps the text in the foreground color', () => {
    const { container } = renderGrid();

    for (const button of dateButtons()) {
      expect(button).toHaveClass('text-foreground');
    }
    expect(container.innerHTML).not.toMatch(/text-white|primary-foreground/);
  });

  it('shows the month total in full', () => {
    renderGrid();

    expect(plain(screen.getByText(/^Total del mes/).textContent)).toEqual(
      'Total del mes: $ 275.000'
    );
  });

  it('names each column total and marks the largest with an icon', () => {
    renderGrid();

    expect(
      columnButtons().map((button) => ({
        name: plain(button.getAttribute('aria-label')),
        icon: button.querySelector('svg') !== null,
      }))
    ).toEqual([
      { name: '$ 140.000, total de los lunes, mayor gasto', icon: true },
      { name: '$ 0, total de los martes', icon: false },
      { name: '-$ 5.000, total de los miércoles', icon: false },
      { name: '$ 0, total de los jueves', icon: false },
      { name: '$ 140.000, total de los viernes, mayor gasto', icon: true },
      { name: '$ 0, total de los sábados', icon: false },
      { name: '$ 0, total de los domingos', icon: false },
    ]);
  });

  it('shows the full column total on focus and on press', () => {
    renderGrid();
    const line = () => plain(screen.getByTestId('column-total').textContent);
    const [monday, , wednesday] = columnButtons();

    expect(line()).toEqual('');
    fireEvent.focus(monday);
    expect(line()).toEqual('Total de los lunes: $ 140.000');
    fireEvent.blur(monday);
    expect(line()).toEqual('');
    fireEvent.click(wednesday);
    expect(line()).toEqual('Total de los miércoles: -$ 5.000');
  });

  describe('names with abbreviated amounts', () => {
    const amounts: Record<number, [string, string]> = {
      3: ['40 k', '$ 40.000'],
      7: ['60 k', '$ 60.000'],
      10: ['50 k', '$ 50.000'],
      14: ['80 k', '$ 80.000'],
      19: ['-5 k', '-$ 5.000'],
      31: ['50 k', '$ 50.000'],
    };
    const dateNames = Array.from({ length: 31 }, (_, i) => {
      const date = `${i + 1} de agosto de 2026`;
      const amount = amounts[i + 1];
      return amount
        ? `${i + 1} ${amount[0]}, ${date}, ${amount[1]}`
        : `${i + 1} 0, ${date}`;
    });
    const columnNames = [
      '140 k, total de los lunes: $ 140.000, mayor gasto',
      '0, total de los martes',
      '-5 k, total de los miércoles: -$ 5.000',
      '0, total de los jueves',
      '140 k, total de los viernes: $ 140.000, mayor gasto',
      '0, total de los sábados',
      '0, total de los domingos',
    ];

    afterEach(() => jest.restoreAllMocks());

    it('say the short amount and then the full one below 640 px', () => {
      const { matchMedia } = setViewport(false);
      renderGrid();

      expect(matchMedia).toHaveBeenCalledWith('(min-width: 640px)');
      expect(names(dateButtons())).toEqual(dateNames);
      expect(names(columnButtons())).toEqual(columnNames);
    });

    it('do the same from 640 px when a full amount does not fit', () => {
      setViewport(true);
      jest
        .spyOn(HTMLElement.prototype, 'offsetWidth', 'get')
        .mockReturnValue(90);
      jest.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(80);
      renderGrid();

      expect(names(dateButtons())).toEqual(dateNames);
      expect(names(columnButtons())).toEqual(columnNames);
    });

    it('follow the width of the window', () => {
      const viewport = setViewport(true);
      const { unmount } = renderGrid();
      const name = () => plain(dateButton(14).getAttribute('aria-label'));

      expect(name()).toEqual('14 $ 80.000, 14 de agosto de 2026');
      viewport.resize(false);
      expect(name()).toEqual('14 80 k, 14 de agosto de 2026, $ 80.000');

      unmount();
      expect(viewport.listeners.size).toEqual(0);
    });

    it.each([
      ['narrow', false],
      ['wide', true],
    ] as const)('start with the text on screen, %s', (width, wide) => {
      setViewport(wide);
      renderGrid();

      for (const button of [...dateButtons(), ...columnButtons()]) {
        const name = words(button.getAttribute('aria-label'));
        const visible = onScreen(button, width);
        expect(name.slice(0, visible.length)).toEqual(visible);
      }
    });
  });

  describe('amounts', () => {
    const setWidths = (content: number, available: number) => {
      jest
        .spyOn(HTMLElement.prototype, 'offsetWidth', 'get')
        .mockReturnValue(content);
      jest
        .spyOn(Element.prototype, 'clientWidth', 'get')
        .mockReturnValue(available);
    };

    afterEach(() => jest.restoreAllMocks());

    it('are abbreviated below 640 px and full from there if they fit', () => {
      setWidths(60, 80);
      renderGrid();

      expect(shown(dateButton(14))).toEqual({
        narrow: '80 k',
        wide: '$ 80.000',
      });
      expect(shown(columnButtons()[0])).toEqual({
        narrow: '140 k',
        wide: '$ 140.000',
      });
      const narrow = dateButton(14).querySelector('[data-amount="narrow"]');
      const wide = dateButton(14).querySelector('[data-amount="wide"]');
      expect(narrow).toHaveClass('sm:hidden');
      expect(wide).toHaveClass('hidden', 'sm:inline');
    });

    it('are abbreviated at every width when a full one does not fit', () => {
      setWidths(90, 80);
      renderGrid();

      expect(shown(dateButton(14))).toEqual({ narrow: '80 k', wide: '80 k' });
      expect(shown(columnButtons()[0])).toEqual({
        narrow: '140 k',
        wide: '140 k',
      });
      expect(plain(screen.getByText(/^Total del mes/).textContent)).toEqual(
        'Total del mes: $ 275.000'
      );
    });

    it('are measured again when the grid changes size', () => {
      let resize = () => {};
      const disconnect = jest.fn();
      const original = global.ResizeObserver;
      global.ResizeObserver = class {
        constructor(callback: ResizeObserverCallback) {
          resize = () => callback([], this);
        }
        observe() {}
        unobserve() {}
        disconnect = disconnect;
      };
      setWidths(60, 80);
      const { unmount } = renderGrid();

      setWidths(60, 40);
      act(() => resize());
      expect(shown(dateButton(14)).wide).toEqual('80 k');

      setWidths(60, 80);
      act(() => resize());
      expect(shown(dateButton(14)).wide).toEqual('$ 80.000');

      unmount();
      expect(disconnect).toHaveBeenCalledTimes(1);
      global.ResizeObserver = original;
    });
  });
});
