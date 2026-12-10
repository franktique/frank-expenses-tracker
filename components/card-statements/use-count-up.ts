'use client';

import { useEffect, useRef, useState } from 'react';

/** Cuenta hasta `valor` en menos de un segundo; quieto si así lo pide el sistema. */
export function useCountUp(amount: number): number {
  const [n, setN] = useState(amount);
  const prior = useRef<number | null>(null);
  useEffect(() => {
    const start = prior.current ?? 0;
    prior.current = amount;
    const reducedMotion = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;
    if (reducedMotion || start === amount) {
      setN(amount);
      return;
    }
    const startIndex = performance.now();
    let frame = 0;
    const step = (t: number) => {
      const p = Math.min(1, (t - startIndex) / 800);
      setN(start + (amount - start) * (1 - Math.pow(1 - p, 3)));
      if (p < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [amount]);
  return n;
}
