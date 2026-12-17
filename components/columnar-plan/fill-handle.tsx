'use client';

import type { PointerEvent } from 'react';

interface FillHandleProps {
  onPointerDown: (e: PointerEvent<HTMLElement>) => void;
}

/**
 * Cuadrito de relleno en la esquina inferior derecha de la selección. La celda
 * que lo aloja debe ser `relative`. Se arrastra con el puntero; con teclado se
 * usa Ctrl/⌘ + Shift + →.
 */
export function FillHandle({ onPointerDown }: FillHandleProps) {
  return (
    <div
      role="presentation"
      data-testid="fill-handle"
      onPointerDown={onPointerDown}
      className="absolute -bottom-1 -right-1 z-20 h-2 w-2 cursor-crosshair touch-none border border-background bg-primary"
    />
  );
}
