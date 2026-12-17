/**
 * @jest-environment node
 */
const mockSql = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

import { DELETE, POST } from '../[id]/months/route';

const PLAN_ID = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b';
const ctx = { params: Promise.resolve({ id: PLAN_ID }) };
const START = 24324;

const planRow = (over: Record<string, unknown> = {}) => ({
  id: PLAN_ID,
  name: 'P',
  start_month_key: START,
  month_count: 12,
  initial_balance: '1000.00',
  view_state: {},
  revision: 4,
  previous_revision: 3,
  updated_at: new Date('2026-12-08T00:00:00Z'),
  ...over,
});

/** Lectura de límites → `bounds`; sentencia de escritura → `written`. */
function setup(
  bounds: { start: number; count: number } | null,
  written?: unknown[]
) {
  mockSql.mockImplementation((strings: TemplateStringsArray, ...values) => {
    const text = strings.join('?');
    if (/UPDATE columnar_plans/.test(text)) {
      return Promise.resolve(
        written ?? [
          planRow({
            start_month_key: bounds!.start,
            month_count: bounds!.count,
          }),
        ]
      );
    }
    return Promise.resolve(
      bounds
        ? [{ start_month_key: bounds.start, month_count: bounds.count }]
        : []
    );
  });
}

const post = (body: unknown) =>
  POST(
    new Request('http://t/api', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
    ctx
  );
const del = (qs: string) =>
  DELETE(new Request(`http://t/api/months?${qs}`, { method: 'DELETE' }), ctx);

const writeCall = () =>
  mockSql.mock.calls.find((c) =>
    /UPDATE columnar_plans/.test((c[0] as TemplateStringsArray).join('?'))
  )!;
const writeText = () => (writeCall()[0] as TemplateStringsArray).join('?');

beforeEach(() => mockSql.mockReset());

describe('POST /months', () => {
  it('append agrega un mes al final', async () => {
    setup({ start: START, count: 12 });
    const res = await post({ baseRevision: 3, op: 'append' });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ revision: 4, conflict: false });
    expect(body.plan.monthCount).toBe(12);
    expect(writeCall().slice(1)).toEqual(expect.arrayContaining([0, 1]));
    expect(writeText()).toMatch(/updated_at = now\(\)/);
  });

  it('prepend: start − 1, count + 1 y sin tocar initial_balance', async () => {
    setup({ start: START, count: 12 });
    await post({ baseRevision: 3, op: 'prepend' });
    expect(writeCall().slice(1)).toEqual(expect.arrayContaining([-1, 1]));
    expect(writeText()).not.toMatch(/initial_balance\s*=/);
  });

  it('appendYear suma 12 meses', async () => {
    setup({ start: START, count: 12 });
    await post({ baseRevision: 3, op: 'appendYear' });
    expect(writeCall().slice(1)).toContain(12);
  });

  it('appendYear se rechaza completo con 409 MONTH_LIMIT si supera 120', async () => {
    setup({ start: START, count: 109 });
    const res = await post({ baseRevision: 3, op: 'appendYear' });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('MONTH_LIMIT');
    expect(
      mockSql.mock.calls.some((c) =>
        /UPDATE columnar_plans/.test((c[0] as TemplateStringsArray).join('?'))
      )
    ).toBe(false);
  });

  it('appendYear con 108 meses llega justo a 120', async () => {
    setup({ start: START, count: 108 });
    expect((await post({ baseRevision: 3, op: 'appendYear' })).status).toBe(
      200
    );
  });

  it('conflict true si baseRevision difiere de la revisión previa', async () => {
    setup({ start: START, count: 12 });
    const body = await (await post({ baseRevision: 1, op: 'append' })).json();
    expect(body.conflict).toBe(true);
  });

  it('duplicateToNext copia las celdas de sourceMonthKey en una sentencia', async () => {
    setup({ start: START, count: 12 }, [
      planRow({
        month_count: 13,
        copied_cells: [
          {
            rowId: 'r1',
            monthKey: START + 12,
            paymentType: 'debit',
            amount: '5.00',
          },
          {
            rowId: 'r1',
            monthKey: START + 12,
            paymentType: 'credit',
            amount: '2.50',
          },
        ],
      }),
    ]);
    const res = await post({
      baseRevision: 3,
      op: 'duplicateToNext',
      sourceMonthKey: START + 3,
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.plan.monthCount).toBe(13);
    expect(body.cells).toEqual([
      {
        rowId: 'r1',
        monthKey: START + 12,
        paymentType: 'debit',
        amount: '5.00',
      },
      {
        rowId: 'r1',
        monthKey: START + 12,
        paymentType: 'credit',
        amount: '2.50',
      },
    ]);
    expect(writeText()).toMatch(/INSERT INTO columnar_plan_cells/);
    // Cada tipo de pago se copia con su propio tipo.
    expect(writeText()).toMatch(/row_id, month_key, payment_type, amount/);
    expect(writeText()).toMatch(/c\.payment_type, c\.amount/);
    expect(writeText()).toMatch(/'paymentType', copied\.payment_type/);
    expect(writeCall().slice(1)).toContain(START + 3);
    expect(writeCall().slice(1)).toContain(START + 12);
    const writes = mockSql.mock.calls.filter((c) =>
      /INSERT|UPDATE|DELETE/.test((c[0] as TemplateStringsArray).join('?'))
    );
    expect(writes).toHaveLength(1);
  });

  it.each([START - 1, START + 12, START + 99])(
    'duplicateToNext con sourceMonthKey %s fuera de rango → 400 VALIDATION',
    async (src) => {
      setup({ start: START, count: 12 });
      const res = await post({
        baseRevision: 3,
        op: 'duplicateToNext',
        sourceMonthKey: src,
      });
      expect(res.status).toBe(400);
      expect(await res.json()).toMatchObject({
        code: 'VALIDATION',
        field: 'sourceMonthKey',
      });
    }
  );

  it('duplicateToNext con 120 meses → 409 MONTH_LIMIT', async () => {
    setup({ start: START, count: 120 });
    const res = await post({
      baseRevision: 3,
      op: 'duplicateToNext',
      sourceMonthKey: START,
    });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('MONTH_LIMIT');
  });

  it('op desconocida → 400; plan inexistente → 404', async () => {
    expect((await post({ baseRevision: 0, op: 'x' })).status).toBe(400);
    setup(null);
    expect((await post({ baseRevision: 0, op: 'append' })).status).toBe(404);
  });
});

describe('DELETE /months', () => {
  it('position=last borra las celdas del último mes y reduce month_count', async () => {
    setup({ start: START, count: 12 });
    const res = await del('position=last&baseRevision=3');
    expect(res.status).toBe(200);
    expect((await res.json()).conflict).toBe(false);
    expect(writeText()).toMatch(/DELETE FROM columnar_plan_cells/);
    // El borrado filtra por mes y no por tipo de pago: se van los dos.
    expect(writeText()).not.toMatch(/c\.payment_type\s*=/);
    expect(writeCall().slice(1)).toContain(0);
    expect(writeCall().slice(1)).toContain(-1);
  });

  it('el mes a borrar se calcula en la misma sentencia, sin lectura previa (T124)', async () => {
    setup({ start: START, count: 12 });
    await del('position=last&baseRevision=3');
    expect(mockSql).toHaveBeenCalledTimes(1);
    expect(writeText()).toMatch(
      /prev\.start_month_key \+ prev\.month_count - 1/
    );
    expect(writeCall().slice(1)).not.toContain(START + 11);
  });

  it('position=first borra el primer mes y avanza start_month_key', async () => {
    setup({ start: START, count: 12 });
    await del('position=first&baseRevision=3');
    expect(writeText()).toMatch(/prev\.start_month_key/);
    expect(writeCall().slice(1)).toEqual(expect.arrayContaining([1, -1]));
    expect(writeText()).not.toMatch(/initial_balance\s*=/);
  });

  it('409 LAST_MONTH con un solo mes y no escribe', async () => {
    setup({ start: START, count: 1 }, []);
    const res = await del('position=last&baseRevision=3');
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe('LAST_MONTH');
  });

  it('404 PLAN_NOT_FOUND si el plan no existe', async () => {
    setup(null, []);
    const res = await del('position=last&baseRevision=3');
    expect(res.status).toBe(404);
  });

  it('400 con position o baseRevision inválidos', async () => {
    expect((await del('position=middle&baseRevision=3')).status).toBe(400);
    expect((await del('position=last')).status).toBe(400);
  });
});
