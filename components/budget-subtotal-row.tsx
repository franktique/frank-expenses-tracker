import { TableCell, TableRow } from '@/components/ui/table';
import { getSubtotalLabel } from '@/lib/category-order';
import { formatCurrency } from '@/lib/utils';
import {
  calculateBudgetTotals,
  type BudgetSummaryItem,
} from '@/types/dashboard';

/** Cierra un grupo de categorías con el mismo orden en el Resumen de Presupuesto. */
export function BudgetSubtotalRow({
  items,
  balance,
}: {
  items: BudgetSummaryItem[];
  /** Saldo acumulado al cierre del grupo; no es una suma de sus filas. */
  balance: number;
}) {
  const totals = calculateBudgetTotals(items);
  const negativeClass = (value: number) =>
    value < 0 ? 'text-right text-destructive' : 'text-right';

  return (
    <TableRow className="border-b-2 bg-muted/50 font-semibold">
      <TableCell className="border-l-4 border-l-primary">
        {getSubtotalLabel(items)}
      </TableCell>
      <TableCell />
      <TableCell className="text-right">
        {formatCurrency(totals.totalCreditBudget)}
      </TableCell>
      <TableCell className="text-right">
        {formatCurrency(totals.totalCashDebitBudget)}
      </TableCell>
      <TableCell className="text-right">
        {formatCurrency(totals.totalActualAmount)}
      </TableCell>
      <TableCell className="text-right">
        {formatCurrency(totals.totalCreditAmount)}
      </TableCell>
      <TableCell className="text-right">
        {formatCurrency(totals.totalDebitAmount)}
      </TableCell>
      <TableCell className="text-right">
        {formatCurrency(totals.totalCashAmount)}
      </TableCell>
      <TableCell className={negativeClass(totals.totalRemaining)}>
        {formatCurrency(totals.totalRemaining)}
      </TableCell>
      <TableCell className={negativeClass(balance)}>
        {formatCurrency(balance)}
      </TableCell>
    </TableRow>
  );
}
