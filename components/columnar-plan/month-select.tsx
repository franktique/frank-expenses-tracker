'use client';

import { formatMonthLabel } from '@/lib/columnar-plan/months';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { MonthKey } from '@/types/columnar-plan';

export function MonthSelect({
  label,
  value,
  monthKeys,
  onChange,
  extraOptions,
}: {
  label: string;
  value: string;
  monthKeys: readonly MonthKey[];
  onChange: (value: string) => void;
  extraOptions?: { value: string; label: string; disabled?: boolean }[];
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {monthKeys.map((mk) => (
          <SelectItem key={mk} value={String(mk)}>
            {formatMonthLabel(mk)}
          </SelectItem>
        ))}
        {extraOptions?.map((o) => (
          <SelectItem key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
