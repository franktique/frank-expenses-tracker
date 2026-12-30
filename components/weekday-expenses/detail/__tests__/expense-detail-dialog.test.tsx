import { useState } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ExpenseDetailDialog } from '@/components/weekday-expenses/detail/expense-detail-dialog';
import { itemsPages, periods } from '@/lib/weekday-expenses/__tests__/fixtures';
import {
  installFetchDouble,
  type FetchDouble,
} from '@/lib/weekday-expenses/__tests__/fetch-double';
import { itemsUrl } from '@/lib/weekday-expenses/api-client';
import type { DetailRequest, ItemsResponse } from '@/types/weekday-expenses';

const monday: DetailRequest = {
  scope: 'weekday',
  weekday: 1,
  periodIds: [periods[2].id],
  measure: 'total',
};
const url = (offset: number, request: DetailRequest = monday) =>
  itemsUrl(request, offset);

const single: ItemsResponse = {
  count: 1,
  amountCents: 5000000,
  categories: [
    {
      categoryId: '66666666-6666-4666-8666-666666666666',
      categoryName: 'Hogar',
      count: 1,
      amountCents: 5000000,
    },
  ],
  items: [
    {
      id: 'a',
      date: '2026-08-31',
      periodName: 'Septiembre 2026',
      categoryName: 'Hogar',
      description: 'Mercado',
      amountCents: 5000000,
    },
  ],
  nextOffset: null,
};

let fetchDouble: FetchDouble;
beforeEach(() => {
  fetchDouble = installFetchDouble();
});
afterEach(() => fetchDouble.restore());

const onClose = jest.fn();

function Harness({ request }: { request: DetailRequest }) {
  const [open, setOpen] = useState<DetailRequest | null>(null);
  return (
    <>
      <button onClick={() => setOpen(request)}>Lunes</button>
      <ExpenseDetailDialog
        request={open}
        onClose={() => {
          onClose();
          setOpen(null);
        }}
      />
    </>
  );
}

const open = async (request: DetailRequest = monday) => {
  const user = userEvent.setup();
  render(<Harness request={request} />);
  await user.click(screen.getByRole('button', { name: 'Lunes' }));
  return user;
};

const dialog = () => screen.getByRole('dialog');
const rows = () => within(dialog()).queryAllByRole('listitem');
const descriptions = () =>
  rows().map((row) => within(row).getByText(/^Gasto \d+$/).textContent);
const more = () => screen.getByRole('button', { name: 'Mostrar más' });
const plain = (text: string | null) => text?.replace(/\u00a0/g, ' ');

it('is absent without a request', () => {
  render(<ExpenseDetailDialog request={null} onClose={onClose} />);

  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(fetchDouble.calls).toEqual([]);
});

it('shows the day, the count, the sum and every field', async () => {
  await open();

  expect(dialog()).toHaveAccessibleName('Lunes');
  expect(dialog()).toHaveAttribute('lang', 'es');
  expect(screen.getByRole('status')).toHaveTextContent('Cargando gastos…');
  await fetchDouble.resolve(url(0), single);

  expect(plain(screen.getByTestId('detail-summary').textContent)).toBe(
    '1 gasto · $ 50.000'
  );
  expect(
    Array.from(rows()[0].querySelectorAll('span'), (s) => plain(s.textContent))
  ).toEqual([
    'Mercado',
    '$ 50.000',
    '31 de agosto de 2026',
    'Septiembre 2026',
    'Hogar',
  ]);
  expect(
    screen.queryByRole('button', { name: 'Mostrar más' })
  ).not.toBeInTheDocument();
  expect(screen.queryByRole('status')).not.toBeInTheDocument();
  expect(fetchDouble.calls).toEqual([url(0)]);
});

it.each([
  [13, '13 lunes · $ 3.846 en promedio'],
  [1, '1 lunes · $ 50.000 en promedio'],
])('adds %i occurrences and the average', async (occurrences, text) => {
  const request: DetailRequest = {
    ...monday,
    measure: 'average',
    asOf: '2026-12-28',
    occurrences,
  } as DetailRequest;
  await open(request);
  await fetchDouble.resolve(url(0, request), single);

  expect(plain(screen.getByTestId('detail-average').textContent)).toBe(text);
});

it('names a date and says when it has no expenses', async () => {
  const request: DetailRequest = { scope: 'date', date: '2026-08-31' };
  await open(request);
  await fetchDouble.resolve(url(0, request), {
    count: 0,
    amountCents: 0,
    categories: [],
    items: [],
    nextOffset: null,
  });

  expect(dialog()).toHaveAccessibleName('31 de agosto de 2026');
  expect(plain(screen.getByTestId('detail-summary').textContent)).toBe(
    '0 gastos · $ 0'
  );
  expect(dialog()).toHaveTextContent('No hay gastos confirmados');
});

it('says that a day in total has no expenses', async () => {
  await open();
  await fetchDouble.resolve(url(0), {
    count: 0,
    amountCents: 0,
    categories: [],
    items: [],
    nextOffset: null,
  });

  expect(dialog()).toHaveAccessibleName('Lunes');
  expect(plain(screen.getByTestId('detail-summary').textContent)).toBe(
    '0 gastos · $ 0'
  );
  expect(
    within(dialog()).getByText('No hay gastos confirmados')
  ).toBeInTheDocument();
  expect(dialog()).not.toHaveTextContent('No hay gastos para promediar');
  expect(rows()).toHaveLength(0);
  expect(
    screen.queryByRole('button', { name: 'Agrupar por categoría' })
  ).not.toBeInTheDocument();
  expect(screen.queryByTestId('detail-average')).not.toBeInTheDocument();
});

it('does not deny the expenses that an average leaves out', async () => {
  const request: DetailRequest = {
    ...monday,
    measure: 'average',
    asOf: '2026-12-28',
    occurrences: 4,
  } as DetailRequest;
  await open(request);
  await fetchDouble.resolve(url(0, request), {
    count: 0,
    amountCents: 0,
    categories: [],
    items: [],
    nextOffset: null,
  });

  expect(
    within(dialog()).getByText(
      'No hay gastos para promediar en las fechas transcurridas'
    )
  ).toBeInTheDocument();
  expect(dialog()).not.toHaveTextContent('No hay gastos confirmados');
});

it('appends pages of 100, keeping focus and announcing the progress', async () => {
  const user = await open();
  await fetchDouble.resolve(url(0), itemsPages[0]);
  expect(rows()).toHaveLength(100);

  await user.click(more());
  // A second press while loading asks nothing else.
  await user.click(more());
  await fetchDouble.resolve(url(100), itemsPages[1]);

  expect(rows()).toHaveLength(200);
  expect(more()).toHaveFocus();
  expect(screen.getByRole('status')).toHaveTextContent('200 de 250 gastos');

  await user.click(more());
  await fetchDouble.resolve(url(200), itemsPages[2]);

  expect(descriptions()).toEqual(
    Array.from({ length: 250 }, (_, i) => `Gasto ${i + 1}`)
  );
  expect(screen.getByRole('status')).toHaveTextContent('250 de 250 gastos');
  expect(screen.getByRole('status')).toHaveFocus();
  expect(
    screen.queryByRole('button', { name: 'Mostrar más' })
  ).not.toBeInTheDocument();
  expect(fetchDouble.calls).toEqual([url(0), url(100), url(200)]);
});

it('does not repeat an expense that arrives twice', async () => {
  const user = await open();
  await fetchDouble.resolve(url(0), itemsPages[0]);
  await user.click(more());
  await fetchDouble.resolve(url(100), {
    ...itemsPages[1],
    items: [itemsPages[0].items[99], ...itemsPages[1].items.slice(0, 99)],
  });

  expect(descriptions()).toEqual(
    Array.from({ length: 199 }, (_, i) => `Gasto ${i + 1}`)
  );
});

it.each<[string, Partial<ItemsResponse>]>([
  ['count', { count: 251 }],
  ['sum', { amountCents: 1 }],
])('starts over when the %s changes between pages', async (_, change) => {
  const user = await open();
  await fetchDouble.resolve(url(0), itemsPages[0]);
  await user.click(more());
  await fetchDouble.resolve(url(100), { ...itemsPages[1], ...change });

  expect(rows()).toHaveLength(0);
  await fetchDouble.resolve(url(0), single);

  expect(rows()).toHaveLength(1);
  expect(fetchDouble.calls).toEqual([url(0), url(100), url(0)]);
});

it('retries the first page after an error', async () => {
  const user = await open();
  await fetchDouble.fail(url(0), 500);

  expect(screen.getByRole('alert')).toHaveTextContent(
    'No se pudieron cargar los gastos'
  );
  await user.click(screen.getByRole('button', { name: 'Reintentar' }));
  await fetchDouble.resolve(url(0), single);

  expect(rows()).toHaveLength(1);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

it('keeps the list when a further page fails and tries it again', async () => {
  const user = await open();
  await fetchDouble.resolve(url(0), itemsPages[0]);
  await user.click(more());
  await fetchDouble.fail(url(100));

  expect(rows()).toHaveLength(100);
  expect(screen.getByRole('alert')).toHaveTextContent(
    'No se pudieron cargar los gastos'
  );
  expect(more()).toHaveFocus();

  await user.click(more());
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  await fetchDouble.resolve(url(100), itemsPages[1]);

  expect(rows()).toHaveLength(200);
});

it.each(['Cerrar', 'Escape'])(
  'returns focus to the origin when closed with %s',
  async (how) => {
    const user = await open();
    await fetchDouble.resolve(url(0), single);

    if (how === 'Escape') await user.keyboard('{Escape}');
    else await user.click(screen.getByRole('button', { name: 'Cerrar' }));

    expect(onClose.mock.calls).toEqual([[]]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Lunes' })).toHaveFocus()
    );
  }
);

it('aborts a pending request when closed', async () => {
  const user = await open();
  await user.keyboard('{Escape}');

  expect(fetchDouble.aborted).toEqual([url(0)]);
});

it('switches between the totals by category and the detail', async () => {
  const user = await open();
  await fetchDouble.resolve(url(0), {
    ...itemsPages[0],
    // More than the 100 expenses received: the totals cover all of them.
    categories: [
      {
        categoryId: '66666666-6666-4666-8666-666666666666',
        categoryName: 'Hogar',
        count: 249,
        amountCents: 70000000,
      },
      {
        categoryId: '77777777-7777-4777-8777-777777777777',
        categoryName: 'Comida',
        count: 1,
        amountCents: 5000000,
      },
    ],
  });

  await user.click(
    screen.getByRole('button', { name: 'Agrupar por categoría' })
  );

  expect(
    rows().map((row) =>
      Array.from(row.querySelectorAll('span'), (s) => plain(s.textContent))
    )
  ).toEqual([
    ['Hogar', '$ 700.000', '249 gastos'],
    ['Comida', '$ 50.000', '1 gasto'],
  ]);
  expect(
    screen.queryByRole('button', { name: 'Mostrar más' })
  ).not.toBeInTheDocument();

  const back = screen.getByRole('button', { name: 'Ver detalle' });
  expect(back).toHaveFocus();
  await user.click(back);

  expect(descriptions()).toEqual(
    Array.from({ length: 100 }, (_, i) => `Gasto ${i + 1}`)
  );
  expect(more()).toBeInTheDocument();
  expect(fetchDouble.calls).toEqual([url(0)]);
});
