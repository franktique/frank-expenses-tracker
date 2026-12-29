'use client';

import { useState } from 'react';
import { FileSpreadsheet, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/ui/use-toast';
import { objectsToExcel, downloadExcel, ExcelColumn } from '@/lib/csv-export';
import { format } from 'date-fns';
import { es } from 'date-fns/locale';
import { BudgetSummaryItem, calculateBudgetTotals } from '@/types/dashboard';
import { getSortOrderGroups, getSubtotalLabel } from '@/lib/category-order';

interface ExportBudgetSummaryButtonProps {
  budgetSummary: BudgetSummaryItem[];
  totalIncome: number;
  fundFilter?: { name: string } | null;
  periodName: string;
}

type ExportRow = Partial<BudgetSummaryItem> & { balance: number };

function buildTotalsRow(
  label: string,
  items: BudgetSummaryItem[],
  balance: number
): ExportRow {
  const totals = calculateBudgetTotals(items);
  return {
    category_name: label,
    credit_budget: totals.totalCreditBudget,
    cash_debit_budget: totals.totalCashDebitBudget,
    total_amount: totals.totalActualAmount,
    credit_amount: totals.totalCreditAmount,
    debit_amount: totals.totalDebitAmount,
    cash_amount: totals.totalCashAmount,
    remaining: totals.totalRemaining,
    balance,
  };
}

export function ExportBudgetSummaryButton({
  budgetSummary,
  totalIncome,
  fundFilter,
  periodName,
}: ExportBudgetSummaryButtonProps) {
  const [isExporting, setIsExporting] = useState(false);
  const { toast } = useToast();

  const handleExport = async () => {
    setIsExporting(true);

    try {
      // Prepare data with running balance calculation and totals row
      const dataWithTotals: ExportRow[] = [];
      const subtotalGroups = getSortOrderGroups(budgetSummary);
      let runningBalance = totalIncome;

      // Add each item with calculated running balance
      budgetSummary.forEach((item) => {
        runningBalance -= item.debit_amount + item.cash_amount;
        dataWithTotals.push({ ...item, balance: runningBalance });

        const group = subtotalGroups.get(item.category_id);
        if (group) {
          dataWithTotals.push(
            buildTotalsRow(getSubtotalLabel(group), group, runningBalance)
          );
        }
      });

      if (budgetSummary.length > 0) {
        dataWithTotals.push(
          buildTotalsRow('TOTAL', budgetSummary, runningBalance)
        );
      }

      // Define columns for Excel export with currency formatting
      const columns: ExcelColumn[] = [
        { header: 'Categoría', key: 'category_name', columnType: 'text' },
        {
          header: 'Presupuesto Crédito',
          key: 'credit_budget',
          columnType: 'currency',
        },
        {
          header: 'Presupuesto Efectivo',
          key: 'cash_debit_budget',
          columnType: 'currency',
        },
        {
          header: 'Gasto Total',
          key: 'total_amount',
          columnType: 'currency',
        },
        {
          header: 'Tarjeta Crédito',
          key: 'credit_amount',
          columnType: 'currency',
        },
        {
          header: 'Tarjeta Débito',
          key: 'debit_amount',
          columnType: 'currency',
        },
        {
          header: 'Efectivo',
          key: 'cash_amount',
          columnType: 'currency',
        },
        {
          header: 'Restante',
          key: 'remaining',
          columnType: 'currency',
        },
        {
          header: 'Saldo',
          key: 'balance',
          columnType: 'currency',
        },
      ];

      // Create Excel workbook
      const sheetName = fundFilter
        ? `Resumen ${fundFilter.name}`
        : 'Resumen Presupuesto';

      const workbook = objectsToExcel(dataWithTotals, columns, sheetName);

      // Generate filename with current date
      const currentDate = format(new Date(), 'yyyy-MM-dd', { locale: es });
      const fundSuffix = fundFilter
        ? `-${fundFilter.name.toLowerCase().replace(/\s+/g, '-')}`
        : '';
      const filename = `resumen-presupuesto-${currentDate}${fundSuffix}.xlsx`;

      // Download the Excel file
      downloadExcel(workbook, filename);

      toast({
        title: 'Exportación completada',
        description: `Resumen de presupuesto del ${periodName} exportado exitosamente`,
      });
    } catch (error) {
      console.error('Error exporting budget summary:', error);
      toast({
        title: 'Error',
        description: 'No se pudo exportar el resumen de presupuesto',
        variant: 'destructive',
      });
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={handleExport}
      disabled={isExporting || budgetSummary.length === 0}
    >
      {isExporting ? (
        <>
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          Exportando...
        </>
      ) : (
        <>
          <FileSpreadsheet className="mr-2 h-4 w-4" />
          Exportar Excel
        </>
      )}
    </Button>
  );
}
