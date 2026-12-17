import { act, renderHook } from '@testing-library/react';
import { useColumnarAutosave } from '@/hooks/use-columnar-autosave';
import { putCells } from '@/lib/columnar-plan/api-client';

jest.mock('@/lib/columnar-plan/api-client', () => ({
  putCells: jest.fn(),
}));

const httpError = (status: number, message = 'x') =>
  Object.assign(new Error(message), { name: 'ApiError', status });

const putCellsMock = putCells as jest.MockedFunction<typeof putCells>;
const ROW = '11111111-1111-4111-8111-111111111111';

const ok = (revision: number, conflict = false) => ({
  revision,
  conflict,
  applied: 1,
  skipped: 0,
});

function setup() {
  return renderHook(() =>
    useColumnarAutosave({ planId: 'plan-1', initialRevision: 3 })
  );
}

async function advance(ms: number) {
  await act(async () => {
    jest.advanceTimersByTime(ms);
  });
}

describe('useColumnarAutosave', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    putCellsMock.mockReset();
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('agrupa con debounce de 400 ms y gana el último valor por celda', async () => {
    putCellsMock.mockResolvedValue(ok(4));
    const { result } = setup();

    act(() => {
      result.current.enqueue([
        { rowId: ROW, monthKey: 24324, paymentType: 'debit', amount: '100' },
      ]);
      result.current.enqueue([
        { rowId: ROW, monthKey: 24324, paymentType: 'debit', amount: '250' },
      ]);
    });
    expect(result.current.pendingKeys.has(`${ROW}:24324:debit`)).toBe(true);

    await advance(399);
    expect(putCellsMock).not.toHaveBeenCalled();
    await advance(1);

    expect(putCellsMock).toHaveBeenCalledTimes(1);
    expect(putCellsMock).toHaveBeenCalledWith('plan-1', {
      baseRevision: 3,
      changes: [
        { rowId: ROW, monthKey: 24324, paymentType: 'debit', amount: '250' },
      ],
    });
    expect(result.current.status).toBe('saved');
    expect(result.current.pendingKeys.size).toBe(0);
    expect(result.current.revision).toBe(4);
  });

  it('envía de inmediato con { immediate: true }', async () => {
    putCellsMock.mockResolvedValue(ok(4));
    const { result } = setup();
    await act(async () => {
      result.current.enqueue(
        [{ rowId: ROW, monthKey: 1, paymentType: 'debit', amount: '5' }],
        {
          immediate: true,
        }
      );
    });
    expect(putCellsMock).toHaveBeenCalledTimes(1);
  });

  it('ante un fallo queda en error, conserva pendientes y reintenta con backoff', async () => {
    putCellsMock.mockRejectedValue(new Error('boom'));
    const { result } = setup();

    act(() => {
      result.current.enqueue([
        { rowId: ROW, monthKey: 1, paymentType: 'debit', amount: '5' },
      ]);
    });
    await advance(400);
    expect(putCellsMock).toHaveBeenCalledTimes(1);
    expect(result.current.status).toBe('error');
    expect(result.current.pendingKeys.has(`${ROW}:1:debit`)).toBe(true);

    await advance(999);
    expect(putCellsMock).toHaveBeenCalledTimes(1);
    await advance(1); // 1 s
    expect(putCellsMock).toHaveBeenCalledTimes(2);

    await advance(1999);
    expect(putCellsMock).toHaveBeenCalledTimes(2);
    await advance(1); // 2 s
    expect(putCellsMock).toHaveBeenCalledTimes(3);

    await advance(4000); // 4 s
    expect(putCellsMock).toHaveBeenCalledTimes(4);

    putCellsMock.mockResolvedValue(ok(9));
    await advance(8000);
    expect(putCellsMock).toHaveBeenCalledTimes(5);
    expect(result.current.status).toBe('saved');
    expect(result.current.pendingKeys.size).toBe(0);
  });

  it('limita el backoff a 30 s', async () => {
    putCellsMock.mockRejectedValue(new Error('boom'));
    const { result } = setup();
    act(() => {
      result.current.enqueue([
        { rowId: ROW, monthKey: 1, paymentType: 'debit', amount: '5' },
      ]);
    });
    await advance(400);
    // Esperas de 1, 2, 4, 8 y 16 s → 6 intentos en total.
    for (const ms of [1000, 2000, 4000, 8000, 16000]) await advance(ms);
    expect(putCellsMock).toHaveBeenCalledTimes(6);
    await advance(29999);
    expect(putCellsMock).toHaveBeenCalledTimes(6);
    await advance(1);
    expect(putCellsMock).toHaveBeenCalledTimes(7);
  });

  it('reintenta al volver la conexión (evento online)', async () => {
    putCellsMock.mockRejectedValueOnce(new Error('offline'));
    const { result } = setup();
    act(() => {
      result.current.enqueue([
        { rowId: ROW, monthKey: 1, paymentType: 'debit', amount: '5' },
      ]);
    });
    await advance(400);
    expect(result.current.status).toBe('error');

    putCellsMock.mockResolvedValue(ok(4));
    await act(async () => {
      window.dispatchEvent(new Event('online'));
    });
    expect(putCellsMock).toHaveBeenCalledTimes(2);
    expect(result.current.status).toBe('saved');
  });

  it('conflict: true dispara el aviso y clearConflict lo quita', async () => {
    putCellsMock.mockResolvedValue(ok(7, true));
    const { result } = setup();
    expect(result.current.conflict).toBe(false);
    act(() => {
      result.current.enqueue([
        { rowId: ROW, monthKey: 1, paymentType: 'debit', amount: '5' },
      ]);
    });
    await advance(400);
    expect(result.current.conflict).toBe(true);
    expect(result.current.revision).toBe(7);
    act(() => result.current.clearConflict());
    expect(result.current.conflict).toBe(false);
  });

  it('flush() espera la cola y devuelve true; false si falla', async () => {
    putCellsMock.mockResolvedValue(ok(4));
    const { result } = setup();
    act(() => {
      result.current.enqueue([
        { rowId: ROW, monthKey: 1, paymentType: 'debit', amount: '5' },
      ]);
    });
    let flushed: boolean | undefined;
    await act(async () => {
      flushed = await result.current.flush();
    });
    expect(flushed).toBe(true);
    expect(putCellsMock).toHaveBeenCalledTimes(1);

    putCellsMock.mockRejectedValue(new Error('boom'));
    act(() => {
      result.current.enqueue([
        { rowId: ROW, monthKey: 2, paymentType: 'debit', amount: '6' },
      ]);
    });
    await act(async () => {
      flushed = await result.current.flush();
    });
    expect(flushed).toBe(false);
  });

  it('flush() sin cambios no llama a la API', async () => {
    const { result } = setup();
    let flushed: boolean | undefined;
    await act(async () => {
      flushed = await result.current.flush();
    });
    expect(flushed).toBe(true);
    expect(putCellsMock).not.toHaveBeenCalled();
  });

  it('un cambio durante el envío no se pierde ni se marca como guardado', async () => {
    let resolve!: (v: ReturnType<typeof ok>) => void;
    putCellsMock.mockImplementationOnce(
      () => new Promise((r) => (resolve = r))
    );
    const { result } = setup();
    act(() => {
      result.current.enqueue(
        [{ rowId: ROW, monthKey: 1, paymentType: 'debit', amount: '5' }],
        {
          immediate: true,
        }
      );
    });
    expect(result.current.status).toBe('saving');
    act(() => {
      result.current.enqueue([
        { rowId: ROW, monthKey: 1, paymentType: 'debit', amount: '9' },
      ]);
    });
    putCellsMock.mockResolvedValue(ok(5));
    await act(async () => {
      resolve(ok(4));
    });
    // El valor nuevo no se da por guardado: se envía en un segundo lote.
    await advance(400);
    expect(putCellsMock).toHaveBeenCalledTimes(2);
    expect(putCellsMock).toHaveBeenLastCalledWith('plan-1', {
      baseRevision: 4,
      changes: [{ rowId: ROW, monthKey: 1, paymentType: 'debit', amount: '9' }],
    });
    expect(result.current.pendingKeys.size).toBe(0);
  });

  describe('clasificación de errores HTTP', () => {
    it.each([500, 503, 429])('%i se reintenta con backoff', async (status) => {
      putCellsMock.mockRejectedValueOnce(httpError(status));
      const { result } = setup();
      act(() => {
        result.current.enqueue([
          { rowId: ROW, monthKey: 1, paymentType: 'debit', amount: '5' },
        ]);
      });
      await advance(400);
      expect(result.current.status).toBe('error');
      putCellsMock.mockResolvedValue(ok(4));
      await advance(1000);
      expect(putCellsMock).toHaveBeenCalledTimes(2);
      expect(result.current.status).toBe('saved');
    });

    it('409 marca conflicto y no reintenta', async () => {
      putCellsMock.mockRejectedValue(httpError(409));
      const { result } = setup();
      act(() => {
        result.current.enqueue([
          { rowId: ROW, monthKey: 1, paymentType: 'debit', amount: '5' },
        ]);
      });
      await advance(400);
      expect(result.current.conflict).toBe(true);
      await advance(60000);
      expect(putCellsMock).toHaveBeenCalledTimes(1);
    });

    it.each([400, 404])(
      '%i marca la celda en error, no reintenta y muestra el aviso',
      async (status) => {
        putCellsMock.mockRejectedValue(httpError(status, 'Monto inválido'));
        const { result } = setup();
        act(() => {
          result.current.enqueue([
            { rowId: ROW, monthKey: 1, paymentType: 'debit', amount: '5' },
          ]);
        });
        await advance(400);
        expect(result.current.status).toBe('error');
        expect(result.current.errorKeys.has(`${ROW}:1:debit`)).toBe(true);
        expect(result.current.pendingKeys.size).toBe(0);
        expect(result.current.errorMessage).toBe('Monto inválido');
        await advance(120000);
        expect(putCellsMock).toHaveBeenCalledTimes(1);

        // flush no entra en bucle y reporta fallo
        let flushed: boolean | undefined;
        await act(async () => {
          flushed = await result.current.flush();
        });
        expect(flushed).toBe(true);
        expect(putCellsMock).toHaveBeenCalledTimes(1);

        // una nueva edición de la celda limpia el error
        putCellsMock.mockResolvedValue(ok(4));
        act(() => {
          result.current.enqueue([
            { rowId: ROW, monthKey: 1, paymentType: 'debit', amount: '6' },
          ]);
        });
        expect(result.current.errorKeys.size).toBe(0);
        await advance(400);
        expect(result.current.status).toBe('saved');
        expect(result.current.errorMessage).toBeNull();
      }
    );
  });

  it('setRevision es monótona: una respuesta fuera de orden no baja la revisión (T115)', () => {
    const { result } = setup();
    act(() => result.current.setRevision(9));
    act(() => result.current.setRevision(5));
    expect(result.current.getRevision()).toBe(9);
    act(() => result.current.resetRevision(2));
    expect(result.current.getRevision()).toBe(2);
  });

  it('mientras hay una petición estructural retenida, el flush de celdas espera y usa la revisión nueva (T115)', async () => {
    putCellsMock.mockResolvedValue(ok(8));
    const { result } = setup();
    act(() => result.current.hold());
    act(() => {
      result.current.enqueue(
        [{ rowId: ROW, monthKey: 24324, paymentType: 'debit', amount: '10' }],
        {
          immediate: true,
        }
      );
    });
    await advance(1000);
    expect(putCellsMock).not.toHaveBeenCalled();
    act(() => result.current.setRevision(7));
    await act(async () => {
      result.current.release();
    });
    expect(putCellsMock).toHaveBeenCalledTimes(1);
    expect(putCellsMock.mock.calls[0][1].baseRevision).toBe(7);
    expect(result.current.conflict).toBe(false);
  });

  it('flush({ bypassHold }) sí envía durante la retención (lo usa la petición estructural)', async () => {
    putCellsMock.mockResolvedValue(ok(4));
    const { result } = setup();
    act(() => result.current.hold());
    act(() => {
      result.current.enqueue([
        { rowId: ROW, monthKey: 24324, paymentType: 'debit', amount: '10' },
      ]);
    });
    await act(async () => {
      await result.current.flush({ bypassHold: true });
    });
    expect(putCellsMock).toHaveBeenCalledTimes(1);
  });

  it('publishRevision avisa a las otras pestañas (T116)', () => {
    const posted: unknown[] = [];
    const original = (global as { BroadcastChannel?: unknown })
      .BroadcastChannel;
    class FakeChannel {
      onmessage: unknown = null;
      postMessage(m: unknown) {
        posted.push(m);
      }
      close() {}
    }
    (global as { BroadcastChannel?: unknown }).BroadcastChannel = FakeChannel;
    try {
      const { result } = setup();
      act(() => result.current.publishRevision(12));
      expect(posted).toEqual([
        expect.objectContaining({ planId: 'plan-1', revision: 12 }),
      ]);
    } finally {
      (global as { BroadcastChannel?: unknown }).BroadcastChannel = original;
    }
  });

  it('guarda Débito y Crédito de la misma fila y mes como entradas separadas', async () => {
    putCellsMock.mockResolvedValue(ok(4));
    const { result } = setup();

    act(() => {
      result.current.enqueue([
        { rowId: ROW, monthKey: 24324, paymentType: 'debit', amount: '100' },
        { rowId: ROW, monthKey: 24324, paymentType: 'credit', amount: '40' },
      ]);
      result.current.enqueue([
        { rowId: ROW, monthKey: 24324, paymentType: 'credit', amount: '70' },
      ]);
    });
    expect(Array.from(result.current.pendingKeys).sort()).toEqual([
      `${ROW}:24324:credit`,
      `${ROW}:24324:debit`,
    ]);

    await advance(400);

    expect(putCellsMock).toHaveBeenCalledTimes(1);
    expect(putCellsMock).toHaveBeenCalledWith('plan-1', {
      baseRevision: 3,
      changes: [
        { rowId: ROW, monthKey: 24324, paymentType: 'debit', amount: '100' },
        { rowId: ROW, monthKey: 24324, paymentType: 'credit', amount: '70' },
      ],
    });
    expect(result.current.pendingKeys.size).toBe(0);
  });
});
