import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DebtCardGroup } from '../debt-card-group';
import type { CardSummary } from '@/lib/debt-tracking/card-limit';
import type { CreditCardDebtGroup } from '@/types/debt-tracking';

jest.mock('@/context/budget-context', () => ({
  useBudget: () => ({ refreshData: jest.fn() }),
}));

const CARD = {
  id: 'card-nu',
  bank_name: 'Nu',
  franchise: 'mastercard',
  last_four_digits: '1111',
  is_active: true,
  cutoff_day: 18,
  credit_limit: 10_000_000,
};

const STATEMENT = {
  id: 'st-nov',
  bank: 'nu' as const,
  lastFour: '1111',
  cutoff: '2026-11-18',
  start: '2026-10-20',
  dueDate: '2026-12-09',
  paymentMonth: 11,
  paymentYear: 2026,
  totalPayment: 3_200_000,
  minimumPayment: 410_000,
  totalBalance: 3_200_000,
  totalBalanceSource: 'printed' as const,
  paymentCategoryId: 'cat-nu',
  sumChecksOk: true,
};

const LIMIT = {
  limit: 10_000_000,
  balance: 3_200_000,
  balanceSource: 'statement' as const,
  balanceCutoff: '2026-11-18',
  available: 6_800_000,
  usedPercent: 32,
  overLimit: false,
  debtsBalance: 3_150_000,
  debtsDifference: -50_000,
};

const summary = (over: Partial<CardSummary> = {}): CardSummary => ({
  card: CARD,
  debts_count: 0,
  limit: LIMIT,
  statements: [STATEMENT],
  ...over,
});

const groupOf = (s: CardSummary): CreditCardDebtGroup => ({
  credit_card: {
    id: s.card.id,
    bank_name: s.card.bank_name,
    franchise: s.card.franchise,
    last_four_digits: s.card.last_four_digits,
  },
  debts: [],
  totals: {
    saldo_total: 0,
    capital_mensual: 0,
    intereses_mensual: 0,
    seguro_mensual: 0,
    pago_mensual_total: 0,
  },
});

function renderGroup(s: CardSummary, onLimitSaved = jest.fn()) {
  render(
    <DebtCardGroup
      group={groupOf(s)}
      summary={s}
      onEdit={jest.fn()}
      onDelete={jest.fn()}
      onLimitSaved={onLimitSaved}
    />
  );
  return { onLimitSaved, user: userEvent.setup() };
}

/** Collapses the non-breaking spaces Intl puts after the currency symbol. */
const flat = (el: HTMLElement) =>
  (el.textContent ?? '').replace(/ /g, ' ').replace(/\s+/g, ' ');

const hasText = (expected: string) => (_: string, el: Element | null) =>
  el !== null &&
  el.children.length === 0 &&
  flat(el as HTMLElement) === expected;

describe('DebtCardGroup limit block', () => {
  it('shows the limit, the available limit and the used percentage', () => {
    renderGroup(summary());

    expect(
      screen.getByText(hasText('Cupo total $ 10.000.000'))
    ).toBeInTheDocument();
    expect(
      screen.getByText(hasText('Cupo disponible $ 6.800.000'))
    ).toBeInTheDocument();
    expect(screen.getByText('32 % usado')).toBeInTheDocument();
    const bar = screen.getByRole('progressbar');
    expect(bar).toHaveAttribute('aria-valuenow', '32');
    expect(bar).toHaveAttribute('aria-valuemin', '0');
    expect(bar).toHaveAttribute('aria-valuemax', '100');
  });

  it('shows the balance with the statement it comes from', () => {
    renderGroup(summary());

    expect(
      screen.getByText(hasText('Saldo actual $ 3.200.000'))
    ).toBeInTheDocument();
    expect(
      screen.getByText('según extracto del 18 nov 2026')
    ).toBeInTheDocument();
    expect(screen.queryByText('saldo calculado')).not.toBeInTheDocument();
  });

  it('marks a computed statement balance', () => {
    renderGroup(
      summary({
        statements: [{ ...STATEMENT, totalBalanceSource: 'computed' }],
      })
    );

    expect(
      screen.getByText('según extracto del 18 nov 2026')
    ).toBeInTheDocument();
    expect(screen.getByText('saldo calculado')).toBeInTheDocument();
  });

  it('shows the registered debts as the source when there is no statement', () => {
    renderGroup(
      summary({
        statements: [],
        limit: {
          ...LIMIT,
          balance: 3_150_000,
          balanceSource: 'debts',
          balanceCutoff: null,
          available: 6_850_000,
          usedPercent: 32,
          debtsDifference: null,
        },
      })
    );

    expect(screen.getByText('según deudas registradas')).toBeInTheDocument();
    expect(screen.queryByText(/Deudas registradas:/)).not.toBeInTheDocument();
  });

  it('flags an over-limit card with a negative available limit and a status alert', () => {
    renderGroup(
      summary({
        limit: {
          ...LIMIT,
          limit: 1_000_000,
          balance: 1_250_000,
          available: -250_000,
          usedPercent: 125,
          overLimit: true,
        },
        card: { ...CARD, credit_limit: 1_000_000 },
      })
    );

    expect(screen.getByText('125 % usado')).toBeInTheDocument();
    expect(
      screen.getByText(hasText('Cupo disponible -$ 250.000'))
    ).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(
      /^Sobrecupo: el saldo supera el cupo en \$\s250\.000$/
    );
    expect(screen.getByRole('progressbar')).toHaveAttribute(
      'aria-valuenow',
      '100'
    );
  });

  it('offers to register the limit when there is none and opens the editor', async () => {
    const { user } = renderGroup(
      summary({
        card: { ...CARD, credit_limit: null },
        statements: [],
        limit: {
          ...LIMIT,
          limit: null,
          available: null,
          usedPercent: null,
          balanceSource: 'debts',
          balanceCutoff: null,
          debtsDifference: null,
        },
      })
    );

    expect(screen.getByText(/Sin cupo registrado/)).toBeInTheDocument();
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument();
    expect(screen.queryByText(/Cupo disponible/)).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Registrar cupo' }));

    expect(screen.getByLabelText('Cupo total')).toBeInTheDocument();
  });

  it('badges an inactive card and not an active one', () => {
    const { unmount } = render(
      <DebtCardGroup
        group={groupOf(summary())}
        summary={summary()}
        onEdit={jest.fn()}
        onDelete={jest.fn()}
        onLimitSaved={jest.fn()}
      />
    );
    expect(screen.queryByText('inactiva')).not.toBeInTheDocument();
    unmount();

    renderGroup(summary({ card: { ...CARD, is_active: false } }));
    expect(screen.getByText('inactiva')).toBeInTheDocument();
  });

  it('shows how far the registered debts are from the statement', () => {
    renderGroup(summary());

    expect(
      screen.getByText(
        hasText(
          'Deudas registradas: $ 3.150.000 (difieren $ 50.000 del extracto)'
        )
      )
    ).toBeInTheDocument();
  });

  it('says the debts match when there is no difference', () => {
    renderGroup(
      summary({
        limit: { ...LIMIT, debtsBalance: 3_200_000, debtsDifference: 0 },
      })
    );

    expect(
      screen.getByText(
        hasText('Deudas registradas: $ 3.200.000 (coinciden con el extracto)')
      )
    ).toBeInTheDocument();
  });

  it('lists the debts badge and keeps the header visible on phones', () => {
    renderGroup(summary({ debts_count: 0 }));

    const header = screen.getByTestId('card-limit-block');
    expect(header.className).not.toMatch(/hidden/);
    expect(within(header).getByText(/Cupo total/)).toBeInTheDocument();
  });

  it('reports the new limit after the editor saves', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ id: CARD.id, credit_limit: 12_000_000 }),
    });
    const { user, onLimitSaved } = renderGroup(summary());

    await user.click(screen.getByRole('button', { name: 'Editar cupo' }));
    const input = screen.getByLabelText('Cupo total');
    await user.clear(input);
    await user.type(input, '12000000{Enter}');

    expect(await screen.findByText(/Cupo total/)).toBeInTheDocument();
    expect(onLimitSaved).toHaveBeenCalledWith('card-nu', 12_000_000);
  });
});

describe('DebtCardGroup statements entry', () => {
  it('shows the statement count and opens the statements sheet', async () => {
    (global.fetch as jest.Mock).mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        statements: [],
        result: { lines: [], leftovers: [] },
      }),
    });
    const { user } = renderGroup(summary());

    await user.click(screen.getByRole('button', { name: 'Extractos (1)' }));

    expect(
      await screen.findByRole('heading', { name: 'Extractos · Nu ···1111' })
    ).toBeInTheDocument();
  });

  it('counts zero statements when the card has none', () => {
    renderGroup(summary({ statements: [] }));

    expect(
      screen.getByRole('button', { name: 'Extractos (0)' })
    ).toBeInTheDocument();
  });
});
