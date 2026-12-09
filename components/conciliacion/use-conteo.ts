'use client';

import { useEffect, useRef, useState } from 'react';

/** Cuenta hasta `valor` en menos de un segundo; quieto si así lo pide el sistema. */
export function useConteo(valor: number): number {
  const [n, setN] = useState(valor);
  const previo = useRef<number | null>(null);
  useEffect(() => {
    const desde = previo.current ?? 0;
    previo.current = valor;
    const quieto = window.matchMedia(
      '(prefers-reduced-motion: reduce)'
    ).matches;
    if (quieto || desde === valor) {
      setN(valor);
      return;
    }
    const inicio = performance.now();
    let cuadro = 0;
    const paso = (t: number) => {
      const p = Math.min(1, (t - inicio) / 800);
      setN(desde + (valor - desde) * (1 - Math.pow(1 - p, 3)));
      if (p < 1) cuadro = requestAnimationFrame(paso);
    };
    cuadro = requestAnimationFrame(paso);
    return () => cancelAnimationFrame(cuadro);
  }, [valor]);
  return n;
}
