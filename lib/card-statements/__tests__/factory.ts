import { withKeys } from '../readers/common';
import type {
  StoredStatement,
  RegisteredExpense,
  StatementLine,
} from '@/types/card-statements';

let n = 0;

export const line = (
  x: Partial<StatementLine> = {}
): Omit<StatementLine, 'key'> => {
  const amount = x.amount ?? 50_000;
  return {
    type: 'purchase',
    date: '2026-11-10',
    description: 'Panadería Aurora',
    installment: 1,
    installments: 1,
    principal: amount,
    interest: 0,
    commission: 0,
    balance: 0,
    rate: 2,
    ...x,
    amount,
  };
};

export const statement = (
  lines: Omit<StatementLine, 'key'>[],
  x: Partial<StoredStatement> = {}
): StoredStatement => ({
  id: 'e1',
  bank: 'nu',
  holder: 'Persona Prueba',
  lastFour: '1111',
  numbers: ['1111'],
  start: '2026-10-20',
  cutoff: '2026-11-19',
  dueDate: '2026-12-09',
  minimumPayment: 0,
  totalPayment: 0,
  totalBalance: 0,
  totalBalanceSource: 'computed',
  status: null,
  sumChecks: [],
  foreignSections: [],
  creditCardId: 'c1',
  cardIds: ['c1'],
  paymentCategoryId: null,
  paymentMonth: 11,
  paymentYear: 2026,
  lines: withKeys(lines),
  ...x,
});

export const expense = (
  x: Partial<RegisteredExpense> = {}
): RegisteredExpense => ({
  id: `g${++n}`,
  date: '2026-11-10',
  description: 'Panadería Aurora',
  store: null,
  amount: 50_000,
  method: 'credit',
  creditCardId: 'c1',
  categoryId: 'k1',
  category: 'Mercado',
  period: 'Noviembre 2026',
  isPending: false,
  ...x,
});
