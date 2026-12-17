/**
 * @jest-environment node
 */
const mockSql = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

import { GET } from '../route';

const text = (strings: TemplateStringsArray) =>
  strings.join('?').replace(/\s+/g, ' ').trim();
const callsWith = (part: string) =>
  mockSql.mock.calls.filter(([s]) => text(s).includes(part));

const NU = {
  id: 'card-nu',
  bank_name: 'Nu',
  franchise: 'mastercard',
  last_four_digits: '1111',
  is_active: true,
  cutoff_day: 18,
  credit_limit: '10000000',
};
const EMPTY_ACTIVE = {
  id: 'card-visa',
  bank_name: 'Bancolombia',
  franchise: 'visa',
  last_four_digits: '2222',
  is_active: true,
  cutoff_day: null,
  credit_limit: null,
};
const INACTIVE_EMPTY = {
  id: 'card-old',
  bank_name: 'Aval',
  franchise: 'visa',
  last_four_digits: '3333',
  is_active: false,
  cutoff_day: null,
  credit_limit: null,
};

const statementData = (cutoff: string, totalBalance: number) => ({
  bank: 'nu',
  holder: 'Persona Prueba',
  lastFour: '1111',
  numbers: ['1111'],
  start: '2026-10-20',
  cutoff,
  dueDate: '2026-12-09',
  minimumPayment: 410_000,
  totalPayment: 3_200_000,
  totalBalance,
  totalBalanceSource: 'printed',
  status: null,
  sumChecks: [{ name: 'purchases', computed: 1, printed: 1, matches: true }],
  foreignSections: [],
  lines: [],
});

const STATEMENT_ROW = {
  id: 'st-nov',
  credit_card_id: 'card-nu',
  payment_category_id: 'cat-nu',
  payment_month: 11,
  payment_year: 2026,
  data: statementData('2026-11-18', 3_200_000),
};
const OLDER_STATEMENT_ROW = {
  ...STATEMENT_ROW,
  id: 'st-oct',
  payment_month: 10,
  data: statementData('2026-10-18', 2_000_000),
};

function setup(rows: {
  cards?: unknown[];
  debts?: unknown[];
  statements?: unknown[];
}) {
  mockSql.mockImplementation(async (strings: TemplateStringsArray) => {
    const query = text(strings);
    if (query.includes('FROM credit_cards')) return rows.cards ?? [];
    if (query.includes('FROM debt_obligations')) return rows.debts ?? [];
    if (query.includes('FROM card_statements')) return rows.statements ?? [];
    throw new Error(`unexpected query: ${query}`);
  });
}

beforeEach(() => {
  mockSql.mockReset();
  jest.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => jest.restoreAllMocks());

describe('GET /api/debt-obligations/cards', () => {
  it('returns every visible card with its limit summary and statements', async () => {
    setup({
      cards: [INACTIVE_EMPTY, NU, EMPTY_ACTIVE],
      debts: [
        { credit_card_id: 'card-nu', debts_count: 2, balance: '3150000' },
      ],
      statements: [STATEMENT_ROW, OLDER_STATEMENT_ROW],
    });

    const response = await GET();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      cards: [
        {
          card: {
            id: 'card-visa',
            bank_name: 'Bancolombia',
            franchise: 'visa',
            last_four_digits: '2222',
            is_active: true,
            cutoff_day: null,
            credit_limit: null,
          },
          debts_count: 0,
          limit: {
            limit: null,
            balance: 0,
            balanceSource: 'debts',
            balanceCutoff: null,
            available: null,
            usedPercent: null,
            overLimit: false,
            debtsBalance: 0,
            debtsDifference: null,
          },
          statements: [],
        },
        {
          card: {
            id: 'card-nu',
            bank_name: 'Nu',
            franchise: 'mastercard',
            last_four_digits: '1111',
            is_active: true,
            cutoff_day: 18,
            credit_limit: 10_000_000,
          },
          debts_count: 2,
          limit: {
            limit: 10_000_000,
            balance: 3_200_000,
            balanceSource: 'statement',
            balanceCutoff: '2026-11-18',
            available: 6_800_000,
            usedPercent: 32,
            overLimit: false,
            debtsBalance: 3_150_000,
            debtsDifference: -50_000,
          },
          statements: [
            {
              id: 'st-nov',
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
              totalBalanceSource: 'printed',
              paymentCategoryId: 'cat-nu',
              sumChecksOk: true,
            },
            {
              id: 'st-oct',
              bank: 'nu',
              lastFour: '1111',
              cutoff: '2026-10-18',
              start: '2026-10-20',
              dueDate: '2026-12-09',
              paymentMonth: 10,
              paymentYear: 2026,
              totalPayment: 3_200_000,
              minimumPayment: 410_000,
              totalBalance: 2_000_000,
              totalBalanceSource: 'printed',
              paymentCategoryId: 'cat-nu',
              sumChecksOk: true,
            },
          ],
        },
      ],
    });
  });

  it('runs one query per table', async () => {
    setup({ cards: [NU, EMPTY_ACTIVE, INACTIVE_EMPTY] });

    await GET();

    expect(mockSql).toHaveBeenCalledTimes(3);
    expect(callsWith('FROM credit_cards')).toHaveLength(1);
    expect(callsWith('FROM debt_obligations')).toHaveLength(1);
    expect(callsWith('FROM card_statements')).toHaveLength(1);
  });

  it('lists an active card without debts and omits an inactive card with nothing', async () => {
    setup({ cards: [EMPTY_ACTIVE, INACTIVE_EMPTY] });

    const body = await (await GET()).json();

    expect(body.cards.map((c: { card: { id: string } }) => c.card.id)).toEqual([
      'card-visa',
    ]);
  });

  it('keeps an inactive card that has statements', async () => {
    setup({
      cards: [{ ...NU, is_active: false }],
      statements: [STATEMENT_ROW],
    });

    const body = await (await GET()).json();

    expect(body.cards).toHaveLength(1);
    expect(body.cards[0].card.is_active).toBe(false);
    expect(body.cards[0].statements).toHaveLength(1);
  });

  it.each([
    ['column credit_limit (42703)', { code: '42703' }],
    ['statement tables (42P01)', { code: '42P01' }],
  ])(
    'answers 409 missing_migration when the %s is missing',
    async (_n, err) => {
      mockSql.mockRejectedValue(err);

      const response = await GET();

      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({
        code: 'missing_migration',
        error: 'Falta preparar el cupo y los extractos.',
      });
    }
  );

  it('answers 500 load_failed on any other error', async () => {
    mockSql.mockRejectedValue(new Error('boom'));

    const response = await GET();

    expect(response.status).toBe(500);
    expect(await response.json()).toEqual({
      code: 'load_failed',
      error: 'No se pudieron cargar las tarjetas.',
    });
  });
});
