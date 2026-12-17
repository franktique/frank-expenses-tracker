import { act, renderHook } from '@testing-library/react';
import {
  resolveColumnFromPoint,
  useColumnarFillDrag,
} from '@/hooks/use-columnar-fill-drag';
import { installPointerEvent } from '@/components/columnar-plan/__tests__/pointer-event-polyfill';
import type { DropTarget } from '@/lib/columnar-plan/fill-actions';

const JAN = 2027 * 12;
const MAR = JAN + 2;

installPointerEvent();

let frames: Map<number, FrameRequestCallback>;
let nextId: number;
const flushFrames = () =>
  act(() => {
    const pending = Array.from(frames.entries());
    frames.clear();
    pending.forEach(([, cb]) => cb(0));
  });

beforeEach(() => {
  frames = new Map();
  nextId = 1;
  jest.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
    const id = nextId++;
    frames.set(id, cb);
    return id;
  });
  jest
    .spyOn(window, 'cancelAnimationFrame')
    .mockImplementation((id) => void frames.delete(id));
});
afterEach(() => jest.restoreAllMocks());

function setup(overrides: { enabled?: boolean } = {}) {
  const container = document.createElement('div');
  document.body.appendChild(container);
  container.setPointerCapture = jest.fn();
  container.releasePointerCapture = jest.fn();
  container.getBoundingClientRect = () =>
    ({ left: 0, right: 1000, top: 0, bottom: 500 }) as DOMRect;
  const resolveColumnAt = jest.fn((x: number): DropTarget | null =>
    x < 0 ? null : { kind: 'month', monthKey: JAN + Math.floor(x / 100) }
  );
  const resolveDropMonth = jest.fn((t: DropTarget | null) =>
    t && t.kind === 'month' && t.monthKey > JAN ? t.monthKey : null
  );
  const onCommit = jest.fn();
  const hook = renderHook(() =>
    useColumnarFillDrag({
      enabled: overrides.enabled ?? true,
      containerRef: { current: container },
      resolveColumnAt,
      resolveDropMonth,
      onCommit,
    })
  );
  const start = (init: Partial<PointerEventInit> = {}) =>
    act(() => {
      hook.result.current.startDrag(
        new PointerEvent('pointerdown', {
          pointerId: 7,
          clientX: 50,
          clientY: 10,
          button: 0,
          pointerType: 'mouse',
          ...init,
        })
      );
    });
  const fire = (type: string, init: PointerEventInit = {}) =>
    act(() => {
      container.dispatchEvent(
        new PointerEvent(type, { pointerId: 7, ...init })
      );
    });
  return { container, hook, start, fire, onCommit, resolveColumnAt };
}

describe('useColumnarFillDrag', () => {
  it('captura el puntero y publica el mes destino mientras se mueve', () => {
    const { container, hook, start, fire } = setup();
    start();
    expect(container.setPointerCapture).toHaveBeenCalledWith(7);
    expect(hook.result.current).toEqual(
      expect.objectContaining({ dragging: true, dropMonthKey: null })
    );

    fire('pointermove', { clientX: 250, clientY: 20 });
    flushFrames();
    expect(hook.result.current).toEqual(
      expect.objectContaining({
        dragging: true,
        dropMonthKey: MAR,
        pointer: { x: 250, y: 20 },
      })
    );
  });

  it('limita pointermove a un cuadro: varios movimientos, un solo cálculo', () => {
    const { start, fire, resolveColumnAt } = setup();
    start();
    fire('pointermove', { clientX: 120, clientY: 0 });
    fire('pointermove', { clientX: 180, clientY: 0 });
    fire('pointermove', { clientX: 250, clientY: 0 });
    expect(frames.size).toBe(1);
    flushFrames();
    expect(resolveColumnAt.mock.calls).toEqual([[250, 0]]);
  });

  it('al soltar con un destino válido aplica una sola vez y termina el arrastre', () => {
    const { container, hook, start, fire, onCommit } = setup();
    start();
    fire('pointermove', { clientX: 250, clientY: 0 });
    fire('pointerup', { clientX: 250, clientY: 0 });
    expect(onCommit.mock.calls).toEqual([[MAR]]);
    expect(hook.result.current).toEqual(
      expect.objectContaining({
        dragging: false,
        dropMonthKey: null,
        pointer: null,
      })
    );
    expect(container.releasePointerCapture).toHaveBeenCalledWith(7);
    fire('pointerup', { clientX: 250, clientY: 0 });
    expect(onCommit).toHaveBeenCalledTimes(1);
  });

  it('soltar sobre el mismo mes o a la izquierda no aplica nada', () => {
    const { hook, start, fire, onCommit } = setup();
    start();
    fire('pointerup', { clientX: 50, clientY: 0 });
    expect(onCommit).not.toHaveBeenCalled();
    expect(hook.result.current.dragging).toBe(false);

    start();
    fire('pointerup', { clientX: -10, clientY: 0 });
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('Escape cancela sin aplicar ni dejar el cuadro pendiente', () => {
    const { hook, start, fire, onCommit } = setup();
    start();
    fire('pointermove', { clientX: 250, clientY: 0 });
    act(() => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(hook.result.current.dragging).toBe(false);
    expect(frames.size).toBe(0);
    fire('pointerup', { clientX: 250, clientY: 0 });
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('pointercancel y perder la captura sin soltar cancelan sin cambios', () => {
    const { hook, start, fire, onCommit } = setup();
    start();
    fire('pointercancel');
    expect(hook.result.current.dragging).toBe(false);
    start();
    fire('lostpointercapture');
    expect(hook.result.current.dragging).toBe(false);
    expect(onCommit).not.toHaveBeenCalled();
  });

  it('ignora punteros táctiles, otros botones y escritorio deshabilitado', () => {
    const touch = setup();
    touch.start({ pointerType: 'touch' });
    expect(touch.hook.result.current.dragging).toBe(false);
    expect(touch.container.setPointerCapture).not.toHaveBeenCalled();

    const secondary = setup();
    secondary.start({ button: 2 });
    expect(secondary.hook.result.current.dragging).toBe(false);

    const disabled = setup({ enabled: false });
    disabled.start();
    expect(disabled.hook.result.current.dragging).toBe(false);
  });

  it('se desplaza en el borde derecho mientras el puntero permanezca ahí', () => {
    const { container, start, fire } = setup();
    Object.defineProperty(container, 'scrollLeft', {
      value: 0,
      writable: true,
    });
    start();
    fire('pointermove', { clientX: 990, clientY: 0 });
    flushFrames();
    expect(container.scrollLeft).toBe(24);
    expect(frames.size).toBe(1);
    flushFrames();
    expect(container.scrollLeft).toBe(48);
  });
});

describe('resolveColumnFromPoint', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  const mount = (html: string) => {
    document.body.innerHTML = html;
    document.elementFromPoint = jest.fn(() =>
      document.querySelector('[data-hit]')
    );
  };

  it('resuelve mes, año y resumen', () => {
    mount('<table><tr><td data-hit data-col-month="24325"></td></tr></table>');
    expect(resolveColumnFromPoint(1, 1)).toEqual({
      kind: 'month',
      monthKey: 24325,
    });
    mount('<table><tr><td data-hit data-col-year="2028"></td></tr></table>');
    expect(resolveColumnFromPoint(1, 1)).toEqual({ kind: 'year', year: 2028 });
    mount(
      '<table><tr><td data-hit data-col-summary="total"></td></tr></table>'
    );
    expect(resolveColumnFromPoint(1, 1)).toEqual({ kind: 'summary' });
  });

  it('devuelve null fuera de las columnas', () => {
    mount('<div data-hit></div>');
    expect(resolveColumnFromPoint(1, 1)).toBeNull();
  });
});
