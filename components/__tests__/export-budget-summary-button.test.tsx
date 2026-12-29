import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import * as XLSX from 'xlsx';
import { ExportBudgetSummaryButton } from '../export-budget-summary-button';
import { downloadExcel } from '@/lib/csv-export';
import type { BudgetSummaryItem } from '@/types/dashboard';

jest.mock('@/lib/csv-export', () => ({
  ...jest.requireActual('@/lib/csv-export'),
  downloadExcel: jest.fn(),
}));
jest.mock('@/components/ui/use-toast', () => ({
  useToast: () => ({ toast: jest.fn() }),
}));

const category = (
  name: string,
  sort_order: number,
  cash_debit_budget: number,
  credit_amount: number,
  cash_amount: number
): BudgetSummaryItem => ({
  category_id: name,
  category_name: name,
  sort_order,
  credit_budget: 10,
  cash_debit_budget,
  expected_amount: 10 + cash_debit_budget,
  total_amount: credit_amount + cash_amount,
  confirmed_amount: credit_amount + cash_amount,
  pending_amount: 0,
  credit_amount,
  debit_amount: 0,
  cash_amount,
  remaining: 10 + cash_debit_budget - credit_amount - cash_amount,
});

it('exports a subtotal after each group, none for the default order', async () => {
  render(
    <ExportBudgetSummaryButton
      budgetSummary={[
        category('Bus', 10, 100, 5, 50),
        category('Mercado', 10, 200, 0, 300),
        category('Ropa', 50, 0, 0, 0),
        category('Salud', 50, 40, 0, 20),
      ]}
      totalIncome={1000}
      periodName="Diciembre"
    />
  );
  await userEvent.click(screen.getByRole('button', { name: 'Exportar Excel' }));
  await waitFor(() => expect(downloadExcel).toHaveBeenCalledTimes(1));

  const workbook = (downloadExcel as jest.Mock).mock.calls[0][0];
  expect(
    XLSX.utils.sheet_to_json(workbook.Sheets['Resumen Presupuesto'], {
      header: 1,
    })
  ).toEqual([
    [
      'Categoría',
      'Presupuesto Crédito',
      'Presupuesto Efectivo',
      'Gasto Total',
      'Tarjeta Crédito',
      'Tarjeta Débito',
      'Efectivo',
      'Restante',
      'Saldo',
    ],
    ['Bus', 10, 100, 55, 5, 0, 50, 55, 950],
    ['Mercado', 10, 200, 300, 0, 0, 300, -90, 650],
    ['Subtotal (orden 10)', 20, 300, 355, 5, 0, 350, -35, 650],
    ['Ropa', 10, 0, 0, 0, 0, 0, 10, 650],
    ['Salud', 10, 40, 20, 0, 0, 20, 30, 630],
    ['TOTAL', 40, 340, 375, 5, 0, 370, 5, 630],
  ]);
});
