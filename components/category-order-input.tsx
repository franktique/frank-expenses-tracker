'use client';

import { useEffect, useState } from 'react';
import { Input } from '@/components/ui/input';
import { useToast } from '@/components/ui/use-toast';
import {
  DEFAULT_CATEGORY_SORT_ORDER,
  MAX_CATEGORY_SORT_ORDER,
  MIN_CATEGORY_SORT_ORDER,
  parseCategorySortOrder,
} from '@/lib/category-order';
import type { Category } from '@/types/funds';

/** Campo de orden de una categoría; guarda con Enter o al salir del campo. */
export function CategoryOrderInput({
  category,
  onSaved,
}: {
  category: Pick<Category, 'id' | 'name' | 'sort_order'>;
  onSaved: () => void | Promise<void>;
}) {
  const { toast } = useToast();
  const saved = category.sort_order ?? DEFAULT_CATEGORY_SORT_ORDER;
  const [text, setText] = useState(String(saved));
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => setText(String(saved)), [saved]);

  const fail = (description: string) => {
    setText(String(saved));
    toast({ title: 'Error', description, variant: 'destructive' });
  };

  const save = async () => {
    const next = parseCategorySortOrder(text);
    if (next === null) {
      fail(
        `El orden debe ser un número entero entre ${MIN_CATEGORY_SORT_ORDER} y ${MAX_CATEGORY_SORT_ORDER}`
      );
      return;
    }
    if (next === saved) {
      setText(String(saved));
      return;
    }
    setIsSaving(true);
    try {
      const response = await fetch(`/api/categories/${category.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sort_order: next }),
      });
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error || 'No se pudo guardar el orden');
      }
      await onSaved();
    } catch (error) {
      fail((error as Error).message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Input
      type="number"
      inputMode="numeric"
      min={MIN_CATEGORY_SORT_ORDER}
      max={MAX_CATEGORY_SORT_ORDER}
      step={1}
      aria-label={`Orden de ${category.name}`}
      className="h-8 w-20"
      value={text}
      disabled={isSaving}
      onChange={(e) => setText(e.target.value)}
      onBlur={save}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') setText(String(saved));
      }}
    />
  );
}
