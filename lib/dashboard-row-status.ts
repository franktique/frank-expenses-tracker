import type { BudgetSummaryItem } from '@/types/dashboard';

export interface CategoryRowStatus {
  backgroundClass: string;
  showPendingIndicator: boolean;
}

const GREEN = 'bg-green-100 dark:bg-green-950/50';

/** Completed mark wins over every other color (spec: color precedence). */
export function getCategoryRowStatus(
  item: BudgetSummaryItem,
  isCompleted: boolean
): CategoryRowStatus {
  if (isCompleted) {
    return {
      backgroundClass: GREEN,
      showPendingIndicator: item.pending_amount > 0,
    };
  }

  let backgroundClass = '';
  if (item.pending_amount > 0) {
    backgroundClass = 'bg-purple-200 dark:bg-purple-900';
  } else if (item.total_amount === 0) {
    backgroundClass = 'bg-white dark:bg-gray-800';
  } else if (item.remaining <= 0) {
    if (
      item.remaining < 0 &&
      Math.abs(item.remaining) >= item.expected_amount * 0.3
    ) {
      backgroundClass = 'bg-red-100 dark:bg-red-950/50';
    } else if (
      item.remaining < 0 &&
      Math.abs(item.remaining) > item.expected_amount * 0.1
    ) {
      backgroundClass = 'bg-yellow-100 dark:bg-yellow-950/50';
    } else {
      backgroundClass = GREEN;
    }
  }
  return { backgroundClass, showPendingIndicator: false };
}
