'use client';

import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import type { SplitMode } from '@/types/business-projections';

interface SplitModeToggleProps {
  value: SplitMode;
  onChange: (mode: SplitMode) => void;
}

export function SplitModeToggle({ value, onChange }: SplitModeToggleProps) {
  return (
    <ToggleGroup
      type="single"
      variant="outline"
      value={value}
      aria-label="Tipo de reparto"
      // Radix emits '' when the active item is pressed again; keep the mode.
      onValueChange={(next) => next && onChange(next as SplitMode)}
    >
      <ToggleGroupItem value="equal" data-testid="bp-split-equal">
        Reparto igual
      </ToggleGroupItem>
      <ToggleGroupItem value="percentage" data-testid="bp-split-percentage">
        Por porcentaje
      </ToggleGroupItem>
    </ToggleGroup>
  );
}
