import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { WeekdayList } from '@/components/weekday-expenses/week/weekday-list';
import { summaryResponse } from '@/lib/weekday-expenses/__tests__/fixtures';
import { buildWeekViewModel } from '@/lib/weekday-expenses/week/view-model';

const nb = (text: string) =>
  text.replace(/\$ /g, '$\u00a0').replace(/ %/g, '\u00a0%');

const totalDays = buildWeekViewModel(summaryResponse, 'total').days;
const averageDays = buildWeekViewModel(summaryResponse, 'average').days;

const nameOf = (button: HTMLElement) => button.getAttribute('aria-label');

describe('WeekdayList', () => {
  it('lists seven buttons from Monday to Sunday', () => {
    render(<WeekdayList days={totalDays} onSelect={jest.fn()} />);

    expect(screen.getAllByRole('button').map(nameOf)).toEqual([
      nb('Lunes, $ 90.000, 43 % del total, mayor gasto. Ver gastos'),
      nb('Martes, $ 0, 0 % del total. Ver gastos'),
      nb('Miércoles, $ 20.000, 10 % del total. Ver gastos'),
      nb('Jueves, $ 10.000, 5 % del total. Ver gastos'),
      nb('Viernes, $ 90.000, 43 % del total, mayor gasto. Ver gastos'),
      nb('Sábado, $ 0, 0 % del total. Ver gastos'),
      nb('Domingo, $ 0, 0 % del total. Ver gastos'),
    ]);
  });

  it('marks the highlighted day with text, icon, border and largest expense', () => {
    render(<WeekdayList days={totalDays} onSelect={jest.fn()} />);
    const [monday, tuesday] = screen.getAllByRole('button');
    const line = nb(
      'Gasto más grande: Arriendo, $ 50.000 (56 % de lo gastado los lunes)'
    );

    expect(monday.textContent).toBe(
      ['Lunes', 'Mayor gasto', nb('$ 90.000'), nb('43 %'), line].join('')
    );
    expect(monday.querySelectorAll('svg[aria-hidden="true"]')).toHaveLength(1);
    expect(monday).toHaveClass('border-2', 'border-foreground');
    expect(monday).toHaveAccessibleDescription(line);

    expect(tuesday.textContent).toBe(['Martes', nb('$ 0'), nb('0 %')].join(''));
    expect(tuesday.querySelectorAll('svg')).toHaveLength(0);
    expect(tuesday).not.toHaveClass('border-2');
    expect(tuesday).not.toHaveAttribute('aria-describedby');
  });

  it('draws each bar in proportion to the largest day', () => {
    render(<WeekdayList days={totalDays} onSelect={jest.fn()} />);

    expect(
      screen.getAllByTestId('weekday-bar').map((bar) => bar.style.width)
    ).toEqual(['100%', '0%', '22.22%', '11.11%', '100%', '0%', '0%']);
  });

  it('shows the average with its occurrences and no share of the total', () => {
    render(<WeekdayList days={averageDays} onSelect={jest.fn()} />);
    const tuesday = screen.getAllByRole('button')[1];

    expect(tuesday.textContent).toBe(
      ['Martes', nb('$ 0'), '8 martes'].join('')
    );
  });

  it('opens a day with the pointer or the keyboard', async () => {
    const user = userEvent.setup();
    const onSelect = jest.fn();
    render(<WeekdayList days={totalDays} onSelect={onSelect} />);

    await user.tab();
    await user.keyboard('{Enter}');
    await user.tab();
    await user.keyboard(' ');
    await user.click(screen.getAllByRole('button')[6]);

    expect(onSelect.mock.calls).toEqual([
      [totalDays[0]],
      [totalDays[1]],
      [totalDays[6]],
    ]);
  });
});
