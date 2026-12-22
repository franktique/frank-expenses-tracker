/**
 * @jest-environment node
 */
const mockSql = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

import { PUT } from '../[id]/cells/route';

const PLAN_ID = '3f2b8c1e-5d4a-4e6f-9a7b-1c2d3e4f5a6b';
const ROW_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const ROW_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const NEW_ROW = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const CAT = '11111111-1111-4111-8111-111111111111';

const ctx = { params: Promise.resolve({ id: PLAN_ID }) };
const put = (body: unknown) =>
  PUT(
    new Request('http://t/api', {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
    ctx
  );

const ok = (over: Record<string, unknown> = {}) =>
  mockSql.mockResolvedValue([
    { revision: 42, previous_revision: 41, valid_count: 2, ...over },
  ]);

beforeEach(() => mockSql.mockReset());

describe('PUT /cells', () => {
  it('aplica un lote con una sola sentencia SQL', async () => {
    ok();
    const res = await put({
      baseRevision: 41,
      changes: [
        { rowId: ROW_A, monthKey: 24324, amount: '1500000' },
        { rowId: ROW_B, monthKey: 24325, amount: '0' },
      ],
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      revision: 42,
      conflict: false,
      applied: 2,
      skipped: 0,
    });
    expect(mockSql).toHaveBeenCalledTimes(1);
    const text = (mockSql.mock.calls[0][0] as TemplateStringsArray).join('?');
    expect(text).toMatch(/DELETE FROM columnar_plan_cells/);
    expect(text).toMatch(/ON CONFLICT/);
    expect(text).toMatch(/updated_at = now\(\)/);
  });

  it('conflict true si baseRevision difiere, pero aplica igual', async () => {
    ok({ valid_count: 1 });
    const res = await put({
      baseRevision: 10,
      changes: [{ rowId: ROW_A, monthKey: 1, amount: '5' }],
    });
    expect(await res.json()).toEqual({
      revision: 42,
      conflict: true,
      applied: 1,
      skipped: 0,
    });
  });

  it('cuenta en skipped los cambios que la sentencia descartó', async () => {
    ok({ valid_count: 1 });
    const res = await put({
      baseRevision: 41,
      changes: [
        { rowId: ROW_A, monthKey: 24324, amount: '10' },
        { rowId: ROW_B, monthKey: 99999, amount: '10' },
      ],
    });
    expect(await res.json()).toEqual({
      revision: 42,
      conflict: false,
      applied: 1,
      skipped: 1,
    });
  });

  it('applied cuenta celdas únicas, no cambios repetidos (T123)', async () => {
    ok({ valid_count: 1 });
    const res = await put({
      baseRevision: 41,
      changes: [
        { rowId: ROW_A, monthKey: 1, amount: '10' },
        { rowId: ROW_A, monthKey: 1, amount: '20' },
      ],
    });
    expect(await res.json()).toEqual({
      revision: 42,
      conflict: false,
      applied: 1,
      skipped: 0,
    });
  });

  it('un monto sobre el tope tumba solo ese lote con 400, sin tocar la BD (T119)', async () => {
    const res = await put({
      baseRevision: 0,
      changes: [
        { rowId: ROW_A, monthKey: 1, amount: '10' },
        { rowId: ROW_B, monthKey: 1, amount: '999999999999.99' },
      ],
    });
    expect(res.status).toBe(400);
    expect(mockSql).not.toHaveBeenCalled();
  });

  it('acepta exactamente el tope 999999999999', async () => {
    ok({ valid_count: 1 });
    const res = await put({
      baseRevision: 0,
      changes: [{ rowId: ROW_A, monthKey: 1, amount: '999999999999' }],
    });
    expect(res.status).toBe(200);
  });

  it('colapsa duplicados (gana el último) antes de enviar', async () => {
    ok({ valid_count: 1 });
    await put({
      baseRevision: 41,
      changes: [
        { rowId: ROW_A, monthKey: 1, amount: '10' },
        { rowId: ROW_A, monthKey: 1, amount: '20' },
      ],
    });
    const arrays = (mockSql.mock.calls[0].slice(1) as unknown[]).filter(
      Array.isArray
    ) as unknown[][];
    const amounts = arrays.find((a) => a.includes('20'))!;
    expect(amounts).toEqual(['20']);
  });

  it.each([
    '--1',
    '1.234',
    'abc',
    '1,5',
    '1234567890123',
    '',
    '999999999999.99',
  ])('amount %p inválido → 400', async (amount) => {
    const res = await put({
      baseRevision: 0,
      changes: [{ rowId: ROW_A, monthKey: 1, amount }],
    });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe('VALIDATION');
    expect(mockSql).not.toHaveBeenCalled();
  });

  it('un paymentType inválido responde 400 VALIDATION con el campo', async () => {
    const res = await put({
      baseRevision: 0,
      changes: [
        { rowId: ROW_A, monthKey: 1, amount: '1' },
        { rowId: ROW_A, monthKey: 1, paymentType: 'cash', amount: '1' },
      ],
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({
      error: expect.any(String),
      code: 'VALIDATION',
      field: 'changes.1.paymentType',
    });
    expect(mockSql).not.toHaveBeenCalled();
  });

  it('débito y crédito de la misma fila y mes son dos celdas distintas', async () => {
    ok({ valid_count: 2 });
    const res = await put({
      baseRevision: 41,
      changes: [
        { rowId: ROW_A, monthKey: 24324, paymentType: 'debit', amount: '100' },
        { rowId: ROW_A, monthKey: 24324, paymentType: 'credit', amount: '50' },
      ],
    });
    expect(await res.json()).toEqual({
      revision: 42,
      conflict: false,
      applied: 2,
      skipped: 0,
    });
    const values = mockSql.mock.calls[0].slice(1);
    expect(values).toContainEqual(['debit', 'credit']);
    expect(values).toContainEqual(['100', '50']);
  });

  it('colapsa duplicados por tipo de pago: gana el último de cada uno', async () => {
    ok({ valid_count: 2 });
    await put({
      baseRevision: 41,
      changes: [
        { rowId: ROW_A, monthKey: 1, paymentType: 'credit', amount: '1' },
        { rowId: ROW_A, monthKey: 1, paymentType: 'debit', amount: '2' },
        { rowId: ROW_A, monthKey: 1, paymentType: 'credit', amount: '3' },
      ],
    });
    const values = mockSql.mock.calls[0].slice(1);
    expect(values).toContainEqual(['credit', 'debit']);
    expect(values).toContainEqual(['3', '2']);
  });

  it('sin paymentType el cambio se guarda como débito', async () => {
    ok({ valid_count: 1 });
    await put({
      baseRevision: 41,
      changes: [{ rowId: ROW_A, monthKey: 1, amount: '10' }],
    });
    expect(mockSql.mock.calls[0].slice(1)).toContainEqual(['debit']);
  });

  it('el upsert y el borrado distinguen el tipo de pago', async () => {
    ok();
    await put({
      baseRevision: 41,
      changes: [
        { rowId: ROW_A, monthKey: 1, paymentType: 'credit', amount: '0' },
      ],
    });
    const text = (mockSql.mock.calls[0][0] as TemplateStringsArray).join('?');
    expect(text).toMatch(/ON CONFLICT \(row_id, month_key, payment_type\)/);
    expect(text).toMatch(/c\.payment_type = v\.payment_type/);
  });

  it('descarta en SQL el crédito de filas que no son de gasto y lo cuenta en skipped', async () => {
    ok({ valid_count: 1 });
    const res = await put({
      baseRevision: 41,
      createRows: [{ id: NEW_ROW, section: 'income', name: 'Bono' }],
      changes: [
        { rowId: NEW_ROW, monthKey: 24324, paymentType: 'debit', amount: '10' },
        {
          rowId: NEW_ROW,
          monthKey: 24324,
          paymentType: 'credit',
          amount: '10',
        },
      ],
    });
    expect(await res.json()).toEqual({
      revision: 42,
      conflict: false,
      applied: 1,
      skipped: 1,
    });
    const text = (mockSql.mock.calls[0][0] as TemplateStringsArray).join('?');
    expect(text).toMatch(/payment_type = 'debit' OR pr\.section = 'expense'/);
  });

  it('rechaza lotes vacíos y de más de 24 000 cambios', async () => {
    expect((await put({ baseRevision: 0, changes: [] })).status).toBe(400);
    const big = Array.from({ length: 24001 }, (_, i) => ({
      rowId: ROW_A,
      monthKey: i,
      amount: '1',
    }));
    expect((await put({ baseRevision: 0, changes: big })).status).toBe(400);
  });

  it('acepta 24 000 cambios', async () => {
    ok({ valid_count: 24000 });
    const big = Array.from({ length: 24000 }, (_, i) => ({
      rowId: ROW_A,
      monthKey: i,
      amount: '1',
    }));
    const res = await put({ baseRevision: 0, changes: big });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      revision: 42,
      conflict: true,
      applied: 24000,
      skipped: 0,
    });
  });

  it('createRows se inserta antes de las celdas en la misma sentencia', async () => {
    ok();
    const res = await put({
      baseRevision: 41,
      createRows: [
        { id: NEW_ROW, section: 'income', name: ' Bono ' },
        { id: ROW_B, section: 'expense', categoryId: CAT },
      ],
      changes: [{ rowId: NEW_ROW, monthKey: 24324, amount: '100' }],
    });
    expect(res.status).toBe(200);
    expect(mockSql).toHaveBeenCalledTimes(1);
    const text = (mockSql.mock.calls[0][0] as TemplateStringsArray).join('?');
    expect(text.indexOf('INSERT INTO columnar_plan_rows')).toBeGreaterThan(-1);
    expect(text.indexOf('INSERT INTO columnar_plan_rows')).toBeLessThan(
      text.indexOf('INSERT INTO columnar_plan_cells')
    );
    const values = mockSql.mock.calls[0].slice(1).flat();
    expect(values).toContain('Bono');
  });

  it('409 NAME_TAKEN si createRows choca y no aplica nada', async () => {
    mockSql.mockRejectedValue(
      Object.assign(new Error('dup'), { code: '23505' })
    );
    const res = await put({
      baseRevision: 0,
      createRows: [{ id: NEW_ROW, section: 'saving', name: 'Ahorro' }],
      changes: [{ rowId: NEW_ROW, monthKey: 1, amount: '1' }],
    });
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      error: 'Ya existe una fila con ese nombre',
      code: 'NAME_TAKEN',
      field: 'name',
    });
    expect(mockSql).toHaveBeenCalledTimes(1);
  });

  it('404 PLAN_NOT_FOUND si el plan no existe o el id no es UUID', async () => {
    mockSql.mockResolvedValue([]);
    const body = {
      baseRevision: 0,
      changes: [{ rowId: ROW_A, monthKey: 1, amount: '1' }],
    };
    expect((await put(body)).status).toBe(404);
    const bad = await PUT(
      new Request('http://t/api', {
        method: 'PUT',
        body: JSON.stringify(body),
      }),
      { params: Promise.resolve({ id: 'nope' }) }
    );
    expect(bad.status).toBe(404);
  });
});

describe('PUT /cells con montos negativos', () => {
  it('envía el monto con signo y la sentencia solo lo admite en ahorros', async () => {
    ok({ valid_count: 1 });
    const res = await put({
      baseRevision: 41,
      changes: [
        { rowId: ROW_A, monthKey: 24324, amount: '-500000' },
        { rowId: ROW_B, monthKey: 24324, amount: '-1' },
      ],
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      revision: 42,
      conflict: false,
      applied: 1,
      skipped: 1,
    });
    const [strings, ...values] = mockSql.mock.calls[0];
    expect(values).toContainEqual(['-500000', '-1']);
    const text = (strings as TemplateStringsArray)
      .join('?')
      .replace(/\s+/g, ' ');
    expect(text).toContain(
      "AND (t.amount::numeric >= 0 OR pr.section = 'saving')"
    );
    expect(text).toContain('FROM valid WHERE amount <> 0');
  });
});
