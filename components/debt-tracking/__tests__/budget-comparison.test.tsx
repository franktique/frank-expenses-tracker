import { render, screen, within } from '@testing-library/react';
import { BudgetComparison } from '../budget-comparison';
import { compareWithBudget } from '@/lib/card-statements/budget-comparison';
import { statement } from '@/lib/card-statements/__tests__/factory';
import { formatPesos } from '@/lib/card-statements/format';

// El texto del DOM se compara con los espacios normalizados.
const price = (n: number) => formatPesos(n).replace(/\u00a0/g, ' ');
const text = (el: HTMLElement) => el.textContent?.replace(/\u00a0/g, ' ');

const PERIOD = { id: 'p-dec', name: 'Diciembre 2026' };
const nu = statement([], {
  id: 's-nu',
  paymentCategoryId: 'cat-nu',
  totalPayment: 3_200_000,
  minimumPayment: 410_000,
});
const second = statement([], {
  id: 's-fa',
  bank: 'falabella',
  lastFour: '2222',
  paymentCategoryId: 'cat-nu',
  totalPayment: 800_000,
  minimumPayment: 90_000,
});

const block = (name: string) => screen.getByRole('region', { name });
const rows = (el: HTMLElement) =>
  Array.from(el.querySelectorAll('dt')).map((dt) => [
    text(dt),
    text(dt.nextElementSibling as HTMLElement),
  ]);

describe('BudgetComparison', () => {
  it('shows the period and total and minimum against budgeted and paid', () => {
    render(
      <BudgetComparison
        comparison={compareWithBudget(
          [nu],
          { 'cat-nu': { expected: 3_500_000, paid: 1_000_000 } },
          'cat-nu',
          { period: PERIOD, month: 11, year: 2026 }
        )}
      />
    );

    expect(screen.getByText('Periodo: Diciembre 2026')).toBeInTheDocument();
    expect(screen.queryByText(/Incluye/)).toBeNull();
    expect(rows(block('Pago total'))).toEqual([
      ['Del extracto', price(3_200_000)],
      ['Presupuestado', price(3_500_000)],
      ['Pagado en el periodo', price(1_000_000)],
      ['Diferencia con el presupuesto', `Alcanza, sobran ${price(300_000)}`],
      ['Por pagar', price(2_200_000)],
    ]);
    expect(rows(block('Pago mínimo'))).toEqual([
      ['Del extracto', price(410_000)],
      ['Presupuestado', price(3_500_000)],
      ['Pagado en el periodo', price(1_000_000)],
      ['Diferencia con el presupuesto', `Alcanza, sobran ${price(3_090_000)}`],
      ['Por pagar', price(0)],
    ]);
  });

  it('says how much is missing when the budget does not cover the payment', () => {
    render(
      <BudgetComparison
        comparison={compareWithBudget(
          [nu],
          { 'cat-nu': { expected: 3_000_000, paid: 0 } },
          'cat-nu',
          { period: PERIOD, month: 11, year: 2026 }
        )}
      />
    );

    expect(
      within(block('Pago total')).getByText(
        `No alcanza, faltan ${price(200_000)}`
      )
    ).toBeInTheDocument();
  });

  it('notes how many statements share the category and sums them', () => {
    render(
      <BudgetComparison
        comparison={compareWithBudget(
          [nu, second],
          { 'cat-nu': { expected: 4_000_000, paid: 100_000 } },
          'cat-nu',
          { period: PERIOD, month: 11, year: 2026 }
        )}
      />
    );

    expect(
      screen.getByText('Incluye 2 extractos que se pagan con esta categoría')
    ).toBeInTheDocument();
    expect(rows(block('Pago total'))[0]).toEqual([
      'Del extracto',
      price(4_000_000),
    ]);
    expect(rows(block('Pago mínimo'))[0]).toEqual([
      'Del extracto',
      price(500_000),
    ]);
  });

  it('shows "sin periodo" and no budget figures when the due month has no period', () => {
    render(
      <BudgetComparison
        comparison={compareWithBudget([nu], {}, 'cat-nu', {
          period: null,
          month: 11,
          year: 2026,
        })}
      />
    );

    expect(screen.getByText('sin periodo')).toBeInTheDocument();
    expect(screen.queryByText(/^Periodo:/)).toBeNull();
    expect(rows(block('Pago total'))).toEqual([
      ['Del extracto', price(3_200_000)],
      ['Presupuestado', '—'],
      ['Pagado en el periodo', '—'],
      ['Diferencia con el presupuesto', '—'],
      ['Por pagar', '—'],
    ]);
  });

  it('asks for the payment category when none is chosen', () => {
    render(<BudgetComparison comparison={null} />);

    expect(screen.getByTestId('budget-comparison')).toHaveTextContent(
      'Elige la categoría de pago para compararla con tu presupuesto.'
    );
    expect(screen.queryByRole('region')).toBeNull();
  });
});
