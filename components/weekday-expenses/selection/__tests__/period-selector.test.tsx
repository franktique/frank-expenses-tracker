import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PeriodSelector } from '@/components/weekday-expenses/selection/period-selector';
import { periods } from '@/lib/weekday-expenses/__tests__/fixtures';

const [nov25, dec25, aug26, sep26, dec26] = periods;
const allIds = periods.map((p) => p.id);

const onChange = jest.fn();
const onFollowActive = jest.fn();

function Harness({
  initial,
  active,
}: {
  initial: string[];
  active: string | null;
}) {
  const [ids, setIds] = useState(initial);
  return (
    <PeriodSelector
      periods={periods}
      selectedIds={ids}
      activePeriodId={active}
      onChange={(next) => {
        onChange(next);
        setIds(next);
      }}
      onFollowActive={onFollowActive}
    />
  );
}

const open = async (
  initial: string[] = [aug26.id],
  active: string | null = aug26.id
) => {
  const user = userEvent.setup();
  render(<Harness initial={initial} active={active} />);
  await user.click(screen.getByRole('button'));
  return user;
};

const box = (name: string) => screen.getByRole('checkbox', { name });
const states = () =>
  screen
    .getAllByRole('checkbox')
    .map((c) => [
      (c as HTMLButtonElement).labels?.[0].textContent,
      c.getAttribute('aria-checked'),
    ]);

it('shows the summary on the button and no list until opened', () => {
  render(<Harness initial={[aug26.id]} active={aug26.id} />);

  expect(screen.getByRole('button')).toHaveTextContent('Agosto 2026');
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
});

it('lists years from newest with their state and count', async () => {
  await open([nov25.id, dec25.id, aug26.id]);

  expect(states()).toEqual([
    ['2026', 'mixed'],
    ['Agosto 2026', 'true'],
    ['Septiembre 2026', 'false'],
    ['Diciembre 2026', 'false'],
    ['2025', 'true'],
    ['Noviembre 2025', 'true'],
    ['Diciembre 2025', 'true'],
  ]);
  expect(box('2026')).toHaveAccessibleDescription('1 de 3');
  expect(box('2025')).toHaveAccessibleDescription('2 de 2');
  expect(screen.getByRole('dialog', { name: 'Periodos' })).toHaveAttribute(
    'lang',
    'es'
  );
});

it('applies each mark at once and stays open', async () => {
  const user = await open();

  await user.click(box('Septiembre 2026'));
  expect(onChange).toHaveBeenLastCalledWith([aug26.id, sep26.id]);
  await user.click(box('Agosto 2026'));
  expect(onChange).toHaveBeenLastCalledWith([sep26.id]);
  expect(onChange).toHaveBeenCalledTimes(2);
  expect(box('Septiembre 2026')).toBeInTheDocument();
});

it('adds the missing periods of a partial year and removes a full one', async () => {
  const user = await open([nov25.id, aug26.id]);

  await user.click(box('2026'));
  expect(onChange).toHaveBeenLastCalledWith([
    nov25.id,
    aug26.id,
    sep26.id,
    dec26.id,
  ]);
  await user.click(box('2026'));
  expect(onChange).toHaveBeenLastCalledWith([nov25.id]);
});

it('selects all, none, or follows the active period', async () => {
  const user = await open();

  await user.click(screen.getByRole('button', { name: 'Elegir todos' }));
  expect(onChange).toHaveBeenLastCalledWith(allIds);
  await user.click(screen.getByRole('button', { name: 'Quitar todos' }));
  expect(onChange).toHaveBeenLastCalledWith([]);
  await user.click(
    screen.getByRole('button', { name: 'Solo el periodo activo' })
  );
  expect(onFollowActive.mock.calls).toEqual([[]]);
  expect(onChange).toHaveBeenCalledTimes(2);
});

it.each([null, 'missing'])(
  'disables following when the active period is %s',
  async (active) => {
    await open([aug26.id], active);

    expect(
      screen.getByRole('button', { name: 'Solo el periodo activo' })
    ).toBeDisabled();
  }
);

it('chooses a whole year from a single month in three actions', async () => {
  const user = await open();
  await user.click(screen.getByRole('button', { name: 'Quitar todos' }));
  await user.click(box('2025'));

  expect(onChange).toHaveBeenLastCalledWith([nov25.id, dec25.id]);
  expect(
    screen.getByRole('button', { name: '2025 · 2 periodos' })
  ).toBeInTheDocument();
});

it('works with the keyboard only', async () => {
  const user = userEvent.setup();
  render(<Harness initial={[aug26.id]} active={aug26.id} />);

  await user.tab();
  await user.keyboard('{Enter}');
  box('Septiembre 2026').focus();
  await user.keyboard(' ');
  expect(onChange).toHaveBeenLastCalledWith([aug26.id, sep26.id]);

  await user.keyboard('{Escape}');
  expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  expect(screen.getByRole('button')).toHaveFocus();
});
