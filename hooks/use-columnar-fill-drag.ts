'use client';

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import type { DropTarget } from '@/lib/columnar-plan/fill-actions';
import type { MonthKey } from '@/types/columnar-plan';

const DROP_SELECTOR = '[data-col-month],[data-col-year],[data-col-summary]';

/** Columna de la grilla bajo un punto de la pantalla, o `null` fuera de ella. */
export function resolveColumnFromPoint(
  x: number,
  y: number
): DropTarget | null {
  const el = document.elementFromPoint?.(x, y)?.closest?.(DROP_SELECTOR);
  if (!el) return null;
  const month = el.getAttribute('data-col-month');
  if (month !== null) return { kind: 'month', monthKey: Number(month) };
  const year = el.getAttribute('data-col-year');
  if (year !== null) return { kind: 'year', year: Number(year) };
  return { kind: 'summary' };
}

export interface FillDragOptions {
  /** Solo escritorio (≥ 768 px). */
  enabled: boolean;
  /** Contenedor con scroll: captura el puntero y se desplaza en los bordes. */
  containerRef: RefObject<HTMLElement>;
  /** Columna bajo el puntero; por defecto `document.elementFromPoint`. */
  resolveColumnAt?: (x: number, y: number) => DropTarget | null;
  /** Mes final del relleno para una columna, o `null` si no hay destino. */
  resolveDropMonth: (target: DropTarget | null) => MonthKey | null;
  /** Suelta con un mes destino válido: aplica el relleno. */
  onCommit: (dropMonthKey: MonthKey) => void;
  /** Distancia al borde del contenedor que activa el auto-scroll. */
  edgeSize?: number;
  /** Píxeles que se desplaza el contenedor por cuadro. */
  scrollStep?: number;
}

export interface FillDragState {
  dragging: boolean;
  dropMonthKey: MonthKey | null;
  /** Posición del puntero (para el tooltip), solo durante el arrastre. */
  pointer: { x: number; y: number } | null;
}

const IDLE: FillDragState = {
  dragging: false,
  dropMonthKey: null,
  pointer: null,
};

/**
 * Arrastre del tirador de relleno con eventos de puntero nativos. Cancelan sin
 * cambios: Escape, `pointercancel` y perder la captura sin soltar.
 */
export function useColumnarFillDrag(options: FillDragOptions) {
  const [state, setState] = useState<FillDragState>(IDLE);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const stopRef = useRef<(() => void) | null>(null);

  const startDrag = useCallback(
    (e: ReactPointerEvent<HTMLElement> | PointerEvent) => {
      const opts = optionsRef.current;
      const container = opts.containerRef.current;
      if (!opts.enabled || !container || stopRef.current) return;
      if ((e.button ?? 0) !== 0 || e.pointerType === 'touch') return;
      e.preventDefault();
      const pointerId = e.pointerId;
      try {
        container.setPointerCapture?.(pointerId);
      } catch {
        // Sin captura el arrastre sigue con los eventos del contenedor.
      }

      const dropAt = (x: number, y: number) =>
        optionsRef.current.resolveDropMonth(
          (optionsRef.current.resolveColumnAt ?? resolveColumnFromPoint)(x, y)
        );

      let pointer = { x: e.clientX ?? 0, y: e.clientY ?? 0 };
      let frame: number | null = null;

      const autoScroll = (): boolean => {
        const { edgeSize = 40, scrollStep = 24 } = optionsRef.current;
        const rect = container.getBoundingClientRect();
        let delta = 0;
        if (pointer.x > rect.right - edgeSize) delta = scrollStep;
        else if (pointer.x < rect.left + edgeSize) delta = -scrollStep;
        if (delta === 0) return false;
        const before = container.scrollLeft;
        container.scrollLeft = before + delta;
        return container.scrollLeft !== before;
      };

      const tick = () => {
        frame = null;
        const scrolled = autoScroll();
        setState({
          dragging: true,
          dropMonthKey: dropAt(pointer.x, pointer.y),
          pointer,
        });
        if (scrolled) frame = requestAnimationFrame(tick);
      };

      const onMove = (ev: PointerEvent) => {
        pointer = { x: ev.clientX, y: ev.clientY };
        if (frame === null) frame = requestAnimationFrame(tick);
      };

      const stop = () => {
        if (frame !== null) cancelAnimationFrame(frame);
        frame = null;
        container.removeEventListener('pointermove', onMove);
        container.removeEventListener('pointerup', onUp);
        container.removeEventListener('pointercancel', stop);
        container.removeEventListener('lostpointercapture', stop);
        document.removeEventListener('keydown', onKey);
        try {
          container.releasePointerCapture?.(pointerId);
        } catch {
          // La captura ya se perdió.
        }
        stopRef.current = null;
        setState(IDLE);
      };
      const onUp = (ev: PointerEvent) => {
        const final = dropAt(ev.clientX, ev.clientY);
        stop();
        if (final !== null) optionsRef.current.onCommit(final);
      };
      const onKey = (ev: KeyboardEvent) => {
        if (ev.key !== 'Escape') return;
        ev.preventDefault();
        stop();
      };

      container.addEventListener('pointermove', onMove);
      container.addEventListener('pointerup', onUp);
      container.addEventListener('pointercancel', stop);
      container.addEventListener('lostpointercapture', stop);
      document.addEventListener('keydown', onKey);
      stopRef.current = stop;
      setState({ dragging: true, dropMonthKey: null, pointer });
    },
    []
  );

  useEffect(() => () => stopRef.current?.(), []);

  return { ...state, startDrag };
}
