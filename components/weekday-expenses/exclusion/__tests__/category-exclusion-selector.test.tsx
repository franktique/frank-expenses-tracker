import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CategoryExclusionSelector } from '@/components/weekday-expenses/exclusion/category-exclusion-selector';

const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const categories = [
  { id: 'c', name: 'Comida' },
  { id: 'a', name: 'Arriendo' },
];

const open = async (excludedIds: string[], list = categories) => {
  const user = userEvent.setup();
  const onChange = jest.fn();
  render(
    <CategoryExclusionSelector
      categories={list}
      excludedIds={excludedIds}
      onChange={onChange}
    />
  );
  await user.click(screen.getByRole('button', { name: /exclu/i }));
  return { user, onChange };
};

describe('CategoryExclusionSelector', () => {
  it('marks the excluded ones and hands over each change', async () => {
    const { user, onChange } = await open(['a']);

    expect(screen.getByRole('checkbox', { name: 'Arriendo' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Comida' })).not.toBeChecked();

    await user.click(screen.getByRole('checkbox', { name: 'Comida' }));
    await user.click(screen.getByRole('checkbox', { name: 'Arriendo' }));
    await user.click(screen.getByRole('button', { name: 'Incluir todas' }));

    expect(onChange.mock.calls).toEqual([[['a', 'c']], [[]], [[]]]);
  });

  it('narrows the list with the search', async () => {
    const { user } = await open([]);

    await user.type(screen.getByRole('searchbox'), 'arri');

    expect(screen.getAllByRole('checkbox')).toHaveLength(1);

    await user.type(screen.getByRole('searchbox'), 'zzz');

    expect(screen.getByText('Ninguna categoría coincide')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Incluir todas' })
    ).toBeDisabled();
  });

  it('blocks more exclusions at the limit', async () => {
    const list = Array.from({ length: 101 }, (_, i) => ({
      id: uuid(i),
      name: `Categoría ${String(i).padStart(3, '0')}`,
    }));
    await open(
      list.slice(0, 100).map((c) => c.id),
      list
    );

    expect(screen.getByRole('status')).toHaveTextContent(
      'Puedes excluir 100 categorías como máximo.'
    );
    expect(
      screen.getByRole('checkbox', { name: 'Categoría 100' })
    ).toBeDisabled();
    expect(
      screen.getByRole('checkbox', { name: 'Categoría 000' })
    ).toBeEnabled();
  });
});
