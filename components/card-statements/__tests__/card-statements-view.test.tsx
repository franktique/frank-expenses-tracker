import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  expense,
  line,
  statement,
} from '@/lib/card-statements/__tests__/factory';
import { formatPesos } from '@/lib/card-statements/format';
import { pairKey, reconcile } from '@/lib/card-statements/matching';
import { statementName } from '@/lib/card-statements/links';
import type {
  ReconciliationResponse,
  StoredStatement,
  RegisteredExpense,
} from '@/types/card-statements';
import { CardStatementsView } from '../card-statements-view';

const mockToast = jest.fn();
const mockHook = {
  data: null as ReconciliationResponse | null,
  status: 'ready' as const,
  reload: jest.fn(),
  setUp: jest.fn(),
  updateExpense: jest.fn(),
  decide: jest.fn(),
  decideMany: jest.fn(),
  link: jest.fn(),
  remove: jest.fn(),
  createExpenses: jest.fn(),
  deleteExpenses: jest.fn(),
};

jest.mock('@/context/budget-context', () => ({
  useBudget: () => ({
    activePeriod: { id: 'p1', name: 'Diciembre 2026' },
    periods: [],
    categories: [],
    openPeriod: jest.fn(),
  }),
}));
jest.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: (...a: unknown[]) => mockToast(...a) }),
}));
jest.mock('../use-card-statements', () => ({
  useCardStatements: () => mockHook,
}));
jest.mock('../upload-statements', () => ({
  useUploads: () => ({ uploads: [] }),
  UploadList: () => null,
  StatementPicker: () => null,
  DropZone: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));
jest.mock('../summary', () => ({ Summary: () => null }));
jest.mock('../statement-cards', () => ({ StatementCards: () => null }));

const CARD = { id: 'c1', bank: 'Nu', lastFour: '1111', active: true };

function load(statements: StoredStatement[], expenses: RegisteredExpense[]) {
  mockHook.data = {
    period: { id: 'p1', name: 'Diciembre 2026', month: 11, year: 2026 },
    statements,
    result: reconcile({
      statements,
      expenses,
      historyStart: '2026-01-01',
      decisions: [],
    }),
    cards: [CARD],
    fixes: {},
    budgets: {},
    suggestions: {},
    otherMonths: [],
  };
}

/** Espera a que termine de guardar: nada queda pendiente al salir del test. */
const settled = () =>
  waitFor(() => expect(screen.queryByText('Guardando…')).toBeNull());

beforeEach(() => {
  jest.clearAllMocks();
  mockHook.updateExpense.mockResolvedValue(undefined);
  mockHook.decideMany.mockResolvedValue(undefined);
  mockHook.decide.mockResolvedValue(undefined);
});

describe('Conciliación: gastos puestos en otra tarjeta', () => {
  const e = statement([
    line({ description: 'Panadería Aurora', amount: 50_000 }),
    line({ description: 'Librería Faro', amount: 30_000, date: '2026-11-12' }),
  ]);
  const onOtherCard = expense({
    description: 'Panadería Aurora',
    amount: 50_000,
    creditCardId: 'c2',
  });
  const cash = expense({
    description: 'Librería Faro',
    amount: 30_000,
    date: '2026-11-12',
    method: 'cash',
    creditCardId: null,
  });
  const name = statementName(e);

  it('muestra los dos en el grupo "Los pusiste en otra tarjeta"', () => {
    load([e], [onOtherCard, cash]);
    render(<CardStatementsView />);

    const group = screen
      .getByRole('heading', {
        name: `Los pusiste en otra tarjeta ${formatPesos(80_000)}`,
      })
      .closest('section');
    expect(group).not.toBeNull();
    const buttons = within(group as HTMLElement)
      .getAllByRole('button')
      .map((b) => b.getAttribute('aria-label'));
    expect(buttons).toEqual([
      `Mover a ${name}: Panadería Aurora, ${formatPesos(50_000)}`,
      `Dejar así: Panadería Aurora, ${formatPesos(50_000)}`,
      `Mover a ${name}: Librería Faro, ${formatPesos(30_000)}`,
      `Dejar así: Librería Faro, ${formatPesos(30_000)}`,
    ]);
    expect(screen.queryByText(/^¿Es este gasto\?/)).toBeNull();
  });

  it('mover el gasto en efectivo lo pasa a crédito en la tarjeta del extracto', async () => {
    load([e], [onOtherCard, cash]);
    render(<CardStatementsView />);

    await userEvent.click(
      screen.getByRole('button', {
        name: `Mover a ${name}: Librería Faro, ${formatPesos(30_000)}`,
      })
    );

    await waitFor(() =>
      expect(mockHook.updateExpense).toHaveBeenCalledTimes(1)
    );
    expect(mockHook.updateExpense).toHaveBeenCalledWith(cash.id, {
      credit_card_id: 'c1',
      payment_method: 'credit',
      date: '2026-11-12',
    });
    await waitFor(() => expect(mockToast).toHaveBeenCalledTimes(1));
    const [toast] = mockToast.mock.calls[0];
    expect({ ...toast, action: undefined }).toEqual({
      title: `Movido a ${name}`,
      description: '"Librería Faro"',
      action: undefined,
    });
    expect(toast.action.props.altText).toBe('Deshacer');

    act(() => {
      toast.action.props.onClick();
    });
    await waitFor(() =>
      expect(mockHook.updateExpense).toHaveBeenCalledTimes(2)
    );
    expect(mockHook.updateExpense).toHaveBeenLastCalledWith(cash.id, {
      credit_card_id: null,
      payment_method: 'cash',
      date: '2026-11-12',
    });
    await settled();
  });

  it('mover el gasto a crédito en otra tarjeta cambia solo la tarjeta', async () => {
    load([e], [onOtherCard, cash]);
    render(<CardStatementsView />);

    await userEvent.click(
      screen.getByRole('button', {
        name: `Mover a ${name}: Panadería Aurora, ${formatPesos(50_000)}`,
      })
    );

    await waitFor(() =>
      expect(mockHook.updateExpense).toHaveBeenCalledTimes(1)
    );
    expect(mockHook.updateExpense).toHaveBeenCalledWith(onOtherCard.id, {
      credit_card_id: 'c1',
      payment_method: 'credit',
      date: '2026-11-10',
    });
    await waitFor(() => expect(mockToast).toHaveBeenCalledTimes(1));
    const [toast] = mockToast.mock.calls[0];
    act(() => {
      toast.action.props.onClick();
    });
    await waitFor(() =>
      expect(mockHook.updateExpense).toHaveBeenCalledTimes(2)
    );
    expect(mockHook.updateExpense).toHaveBeenLastCalledWith(onOtherCard.id, {
      credit_card_id: 'c2',
      payment_method: 'credit',
      date: '2026-11-10',
    });
    await settled();
  });

  it('"Dejar así" da el cobro por bueno sin tocar el gasto', async () => {
    load([e], [onOtherCard, cash]);
    render(<CardStatementsView />);

    await userEvent.click(
      screen.getByRole('button', {
        name: `Dejar así: Librería Faro, ${formatPesos(30_000)}`,
      })
    );

    await waitFor(() => expect(mockHook.decide).toHaveBeenCalledTimes(1));
    expect(mockHook.decide).toHaveBeenCalledWith(
      e.id,
      e.lines[1].key,
      'correct'
    );
    expect(mockHook.updateExpense).not.toHaveBeenCalled();
  });
});

describe('Conciliación: gasto en efectivo con otro nombre', () => {
  const e = statement([
    line({ description: 'Gasolina Terpel', amount: 20_000 }),
  ]);
  const cash = expense({
    description: 'Mercado',
    amount: 20_000,
    method: 'cash',
    creditCardId: null,
  });
  const name = statementName(e);

  it('lo propone en "¿Es este gasto?"', () => {
    load([e], [cash]);
    render(<CardStatementsView />);

    expect(
      screen.getByRole('heading', {
        name: `¿Es este gasto? ${formatPesos(20_000)}`,
      })
    ).toBeInTheDocument();
    expect(screen.queryByText(/^Los pusiste en otra tarjeta/)).toBeNull();
    expect(
      screen.getByRole('button', {
        name: `Sí, mover a ${name}: Gasolina Terpel, ${formatPesos(20_000)}`,
      })
    ).toBeInTheDocument();
  });

  it('confirmarlo marca el par y lo pasa a crédito en la tarjeta del extracto', async () => {
    load([e], [cash]);
    render(<CardStatementsView />);

    await userEvent.click(
      screen.getByRole('button', {
        name: `Sí, mover a ${name}: Gasolina Terpel, ${formatPesos(20_000)}`,
      })
    );

    await waitFor(() =>
      expect(mockHook.updateExpense).toHaveBeenCalledTimes(1)
    );
    expect(mockHook.decideMany).toHaveBeenCalledWith([
      {
        statementId: e.id,
        key: pairKey(e.lines[0].key, cash.id),
        decision: 'is_match',
      },
    ]);
    expect(mockHook.updateExpense).toHaveBeenCalledWith(cash.id, {
      credit_card_id: 'c1',
      payment_method: 'credit',
      date: '2026-11-10',
    });
    await waitFor(() => expect(mockToast).toHaveBeenCalledTimes(1));
    const [toast] = mockToast.mock.calls[0];
    expect({ ...toast, action: undefined }).toEqual({
      title: `Movido a ${name}`,
      action: undefined,
    });
    await settled();
  });
});
