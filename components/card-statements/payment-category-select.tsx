'use client';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import type { Category } from '@/types/funds';

interface PaymentCategorySelectProps {
  /** Une la etiqueta con el selector. */
  id: string;
  value: string | null;
  categories: Category[];
  onChange: (categoryId: string) => void;
}

/** La categoría con la que se paga un extracto. */
export function PaymentCategorySelect({
  id,
  value,
  categories,
  onChange,
}: PaymentCategorySelectProps) {
  return (
    <>
      <label className="text-muted-foreground" htmlFor={id}>
        Se paga con la categoría
      </label>
      <Select value={value ?? ''} onValueChange={onChange}>
        <SelectTrigger id={id} className="h-11">
          <SelectValue placeholder="Elige la categoría" />
        </SelectTrigger>
        <SelectContent>
          {categories.map((c) => (
            <SelectItem key={c.id} value={c.id}>
              {c.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}
