import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CardStatementsPanel } from '../card-statements-panel';
import { reconcile } from '@/lib/card-statements/matching';
import {
  expense,
  line,
  statement,
} from '@/lib/card-statements/__tests__/factory';
import type { CardSummary } from '@/lib/debt-tracking/card-limit';
import type { ReconciliationResponse } from '@/types/card-statements';

const mockToast = jest.fn();
jest.mock('@/context/budget-context', () => ({
  useBudget: () => ({ refreshData: jest.fn() }),
}));
jest.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: (...a: unknown[]) => mockToast(...a) }),
}));

const CARD_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const NOVEMBER = {
  id: 's-nov',
  bank: 'nu',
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
const OCTOBER = {
  ...NOVEMBER,
  id: 's-oct',
  cutoff: '2026-10-19',
  start: '2026-09-20',
  dueDate: null,
  paymentMonth: 9,
  totalPayment: 1_000_000,
};

const summary = (
  statements: CardSummary['statements'] = [NOVEMBER, OCTOBER]
): CardSummary => ({
  card: {
    id: CARD_ID,
    bank_name: 'Nu',
    franchise: 'mastercard',
    last_four_digits: '1111',
    is_active: true,
    cutoff_day: 18,
    credit_limit: 10_000_000,
  },
  debts_count: 0,
  limit: {
    limit: 10_000_000,
    balance: 3_200_000,
    balanceSource: 'statement',
    balanceCutoff: '2026-11-18',
    available: 6_800_000,
    usedPercent: 32,
    overLimit: false,
    debtsBalance: 0,
    debtsDifference: -3_200_000,
  },
  statements,
});

const stored = (id: string, cutoff: string, description: string) =>
  statement([line({ description, amount: 50_000 })], {
    id,
    cutoff,
    totalPayment: 50_000,
    creditCardId: CARD_ID,
    cardIds: [CARD_ID],
  });

const reconciliation = (): ReconciliationResponse => {
  const statements = [
    stored('s-nov', '2026-11-18', 'Panadería Aurora'),
    stored('s-oct', '2026-10-19', 'Librería Central'),
  ];
  return {
    period: { id: 'p1', name: 'Diciembre 2026', month: 11, year: 2026 },
    statements,
    result: reconcile({
      statements,
      expenses: [expense({ creditCardId: CARD_ID })],
      historyStart: '2026-01-01',
      decisions: [],
    }),
    cards: [],
    fixes: {},
    budgets: {},
    suggestions: {},
    otherMonths: [],
  };
};

const answer = (status: number, body: unknown) =>
  Promise.resolve({
    ok: status < 400,
    status,
    json: () => Promise.resolve(body),
  });

const UPLOAD = '/api/card-statements/upload';
const fetchMock = jest.fn();
const uploads = () => fetchMock.mock.calls.filter(([url]) => url === UPLOAD);
const sent = (call: unknown[]) =>
  Object.fromEntries(
    Array.from(((call[1] as RequestInit).body as FormData).entries()).map(
      ([key, value]) => [key, value instanceof File ? value.name : value]
    )
  );

const SAVED = {
  id: 's-new',
  bank: 'nu',
  lastFour: '1111',
  minimumPayment: 410_000,
  lines: 3,
  matches: true,
  replaced: false,
  month: 11,
  year: 2026,
  cutoff: '2026-11-18',
  totalBalance: 3_200_000,
  totalBalanceSource: 'printed',
};

const MISMATCH = {
  code: 'card_mismatch',
  error:
    'Este extracto es de la tarjeta ···2222, no de ···1111. ¿Asociarlo a esta tarjeta?',
  bank: 'nu',
  lastFour: '2222',
  expectedLastFour: '1111',
};

let onChanged: jest.Mock;
const open = (statements?: CardSummary['statements']) => {
  onChanged = jest.fn();
  return render(
    <CardStatementsPanel
      summary={summary(statements)}
      open
      onOpenChange={() => null}
      onChanged={onChanged}
    />
  );
};

const pick = async (name = 'extracto.pdf') => {
  const file = new File(['%PDF-1.7 x'], name, { type: 'application/pdf' });
  await userEvent.upload(screen.getByTestId('statement-files'), file);
};

beforeEach(() => {
  fetchMock.mockReset();
  fetchMock.mockImplementation((url: string) =>
    String(url).startsWith('/api/card-statements?')
      ? answer(200, reconciliation())
      : answer(200, {})
  );
  global.fetch = fetchMock as unknown as typeof fetch;
  // Radix Select pide estas APIs de puntero, que jsdom no trae.
  Element.prototype.hasPointerCapture = () => false;
  Element.prototype.releasePointerCapture = () => undefined;
  Element.prototype.setPointerCapture = () => undefined;
});

describe('CardStatementsPanel', () => {
  it('titula la hoja con la tarjeta y preselecciona el extracto más reciente', async () => {
    open();

    expect(
      screen.getByRole('heading', { name: 'Extractos · Nu ···1111' })
    ).toBeInTheDocument();
    expect(
      screen.getByRole('combobox', { name: 'Extracto' })
    ).toHaveTextContent('Corte 18 nov 2026 · vence 9 dic');
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/card-statements?month=11&year=2026',
        { cache: 'no-store' }
      )
    );
  });

  it('lista los extractos del más nuevo al más viejo y carga el que se elige', async () => {
    open();
    await userEvent.click(screen.getByRole('combobox', { name: 'Extracto' }));

    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual([
      'Corte 18 nov 2026 · vence 9 dic',
      'Corte 19 oct 2026 · pago inmediato',
    ]);

    await userEvent.click(
      screen.getByRole('option', { name: 'Corte 19 oct 2026 · pago inmediato' })
    );

    expect(
      screen.getByRole('combobox', { name: 'Extracto' })
    ).toHaveTextContent('Corte 19 oct 2026 · pago inmediato');
    await waitFor(() =>
      expect(fetchMock).toHaveBeenCalledWith(
        '/api/card-statements?month=9&year=2026',
        { cache: 'no-store' }
      )
    );
  });

  it('muestra el detalle de pago del extracto elegido', async () => {
    open();

    expect(
      await screen.findByText('De dónde sale el pago')
    ).toBeInTheDocument();
    expect(
      screen.getByRole('tab', { name: 'Detalle de pago' })
    ).toHaveAttribute('aria-selected', 'true');
    expect(
      screen.getByRole('tab', { name: 'Gastos y presupuesto' })
    ).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Auditoría' })).toBeInTheDocument();
  });

  it('sin extractos pide cargar el PDF del banco', () => {
    open([]);

    expect(
      screen.getByText(
        'Aún no hay extractos de esta tarjeta. Carga el PDF del banco.'
      )
    ).toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: 'Extracto' })).toBeNull();
    expect(
      screen.queryByRole('button', { name: 'Eliminar extracto' })
    ).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('avisa cuando el extracto no cuadra con sus totales', () => {
    open([{ ...NOVEMBER, sumChecksOk: false }]);

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Este extracto no cuadra con sus totales. Revisa los valores contra el PDF del banco.'
    );
  });

  it('no avisa de descuadre cuando los totales cuadran', () => {
    open([NOVEMBER]);

    expect(screen.queryByText(/no cuadra con sus totales/)).toBeNull();
  });

  it('sube el PDF con la tarjeta esperada y recarga la tarjeta', async () => {
    fetchMock.mockImplementation((url: string) =>
      url === UPLOAD ? answer(201, SAVED) : answer(200, reconciliation())
    );
    open();

    await pick();

    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(uploads()).toHaveLength(1);
    expect(sent(uploads()[0])).toEqual({
      file: 'extracto.pdf',
      expectedCardId: CARD_ID,
    });
    expect(mockToast).not.toHaveBeenCalled();
  });

  it('avisa que reemplazó el extracto y conservó las decisiones', async () => {
    fetchMock.mockImplementation((url: string) =>
      url === UPLOAD
        ? answer(200, { ...SAVED, replaced: true })
        : answer(200, reconciliation())
    );
    open();

    await pick();

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith({
        title:
          'Reemplazó el extracto del corte 18 nov y conservó tus decisiones.',
      })
    );
  });

  it('pregunta si el extracto es de otra tarjeta y Asociar lo manda con confirmCardId', async () => {
    fetchMock.mockImplementation((url: string, init?: RequestInit) => {
      if (url !== UPLOAD) return answer(200, reconciliation());
      return (init?.body as FormData).get('confirmCardId')
        ? answer(201, SAVED)
        : answer(409, MISMATCH);
    });
    open();

    await pick();

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('Este extracto es de otra tarjeta');
    expect(dialog).toHaveTextContent(
      'Este extracto es de la tarjeta ···2222, no de ···1111. ¿Asociarlo a esta tarjeta?'
    );
    expect(onChanged).not.toHaveBeenCalled();

    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Asociar' })
    );

    await waitFor(() => expect(uploads()).toHaveLength(2));
    expect(sent(uploads()[0])).toEqual({
      file: 'extracto.pdf',
      expectedCardId: CARD_ID,
    });
    expect(sent(uploads()[1])).toEqual({
      file: 'extracto.pdf',
      expectedCardId: CARD_ID,
      confirmCardId: CARD_ID,
    });
    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
  });

  it('Cancelar en la pregunta de otra tarjeta no manda nada más', async () => {
    fetchMock.mockImplementation((url: string) =>
      url === UPLOAD ? answer(409, MISMATCH) : answer(200, reconciliation())
    );
    open();

    await pick();

    const dialog = await screen.findByRole('alertdialog');
    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Cancelar' })
    );

    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(uploads()).toHaveLength(1);
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('muestra los bancos que se leen cuando el PDF no se reconoce', async () => {
    const text =
      'No reconozco este extracto. Por ahora leo tarjetas de Nu, Banco Falabella y Davivienda.';
    fetchMock.mockImplementation((url: string) =>
      url === UPLOAD
        ? answer(422, { code: 'unrecognized', error: text })
        : answer(200, reconciliation())
    );
    open();

    await pick();

    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(onChanged).not.toHaveBeenCalled();
  });

  it('pide confirmación para eliminar y avisa que los gastos no cambian', async () => {
    open();
    await userEvent.click(
      screen.getByRole('button', { name: 'Eliminar extracto' })
    );

    const dialog = await screen.findByRole('alertdialog');
    expect(dialog).toHaveTextContent('¿Eliminar este extracto?');
    expect(dialog).toHaveTextContent(
      'Se eliminará este extracto y sus decisiones también en Conciliación de extractos. Los gastos no cambian.'
    );
    expect(fetchMock).not.toHaveBeenCalledWith(
      '/api/card-statements/s-nov',
      expect.anything()
    );
  });

  it('Eliminar borra el extracto seleccionado y recarga la tarjeta', async () => {
    open();
    await userEvent.click(
      screen.getByRole('button', { name: 'Eliminar extracto' })
    );
    const dialog = await screen.findByRole('alertdialog');

    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Eliminar' })
    );

    await waitFor(() => expect(onChanged).toHaveBeenCalledTimes(1));
    expect(fetchMock).toHaveBeenCalledWith('/api/card-statements/s-nov', {
      method: 'DELETE',
    });
  });

  it('si falla eliminar lo dice y no recarga', async () => {
    fetchMock.mockImplementation((_url: string, init?: RequestInit) =>
      init?.method === 'DELETE'
        ? answer(500, {})
        : answer(200, reconciliation())
    );
    open();
    await userEvent.click(
      screen.getByRole('button', { name: 'Eliminar extracto' })
    );
    const dialog = await screen.findByRole('alertdialog');

    await userEvent.click(
      within(dialog).getByRole('button', { name: 'Eliminar' })
    );

    await waitFor(() =>
      expect(mockToast).toHaveBeenCalledWith({
        title: 'No se eliminó',
        description: 'No se pudo eliminar el extracto.',
        variant: 'destructive',
      })
    );
    expect(onChanged).not.toHaveBeenCalled();
  });
});
