'use client';

import { useId, useState } from 'react';
import { ChevronDown, FilterX } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { MAX_EXCLUDED_CATEGORIES } from '@/lib/weekday-expenses/api-client';
import {
  searchCategories,
  summarizeExclusion,
  toggleExclusion,
} from '@/lib/weekday-expenses/exclusion/rules';
import type { CategoryRef } from '@/types/weekday-expenses';

interface CategoryExclusionSelectorProps {
  categories: CategoryRef[];
  excludedIds: string[];
  onChange: (ids: string[]) => void;
}

// `outline` hovers with white text on the accent colour.
const HOVER = 'hover:bg-muted hover:text-foreground';

export function CategoryExclusionSelector({
  categories,
  excludedIds,
  onChange,
}: CategoryExclusionSelectorProps) {
  const id = useId();
  const [query, setQuery] = useState('');
  const full = excludedIds.length >= MAX_EXCLUDED_CATEGORIES;
  const matches = searchCategories(categories, query);

  return (
    <Popover onOpenChange={() => setQuery('')}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className={`${HOVER} ${excludedIds.length ? 'border-foreground bg-muted' : ''}`}
        >
          <FilterX aria-hidden="true" />
          {summarizeExclusion(excludedIds.length)}
          <ChevronDown aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        lang="es"
        aria-label="Categorías excluidas"
        align="end"
        collisionPadding={16}
        className="flex max-h-[min(var(--radix-popover-content-available-height),28rem)] w-[calc(100vw-2rem)] flex-col gap-2 sm:w-80"
      >
        <p className="text-sm text-muted-foreground">
          Las categorías marcadas no cuentan en esta página.
        </p>
        <Input
          type="search"
          aria-label="Buscar categoría"
          placeholder="Buscar categoría"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <Button
          variant="outline"
          size="sm"
          className={`self-start ${HOVER}`}
          disabled={excludedIds.length === 0}
          onClick={() => onChange([])}
        >
          Incluir todas
        </Button>
        {full && (
          <p role="status" className="text-sm">
            Puedes excluir {MAX_EXCLUDED_CATEGORIES} categorías como máximo.
          </p>
        )}
        {matches.length === 0 ? (
          <p className="text-sm">Ninguna categoría coincide</p>
        ) : (
          <ul className="min-h-0 overflow-y-auto">
            {matches.map((category) => {
              const excluded = excludedIds.includes(category.id);
              return (
                <li key={category.id} className="flex items-center gap-2">
                  <Checkbox
                    id={`${id}-${category.id}`}
                    checked={excluded}
                    disabled={full && !excluded}
                    onCheckedChange={(checked) =>
                      onChange(
                        toggleExclusion(
                          excludedIds,
                          category.id,
                          checked === true
                        )
                      )
                    }
                  />
                  <label
                    htmlFor={`${id}-${category.id}`}
                    className="min-w-0 flex-1 break-words py-1 text-sm"
                  >
                    {category.name}
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </PopoverContent>
    </Popover>
  );
}
