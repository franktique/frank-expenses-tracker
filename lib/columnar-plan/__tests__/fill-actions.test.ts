import {
  applyIncrease,
  canDuplicateToNext,
  clearMonth,
  copyToMonths,
  duplicateMonth,
  fillRight,
  fillSourcesFromSelection,
  fillToEnd,
  increaseRow,
  planFill,
  resolveDropMonth,
  previewIncreaseFactors,
} from '../fill-actions';
import { monthRange, toMonthKey } from '../months';

const PESO = 100; // centavos por peso
const START = toMonthKey(2027, 0);
const MONTHS = monthRange(START, 24); // ene 2027 – dic 2028
const R = 'row-1';
const key = (row: string, mk: number, pt: 'debit' | 'credit' = 'debit') =>
  `${row}:${mk}:${pt}`;
const BOTH = ['debit', 'credit'] as const;

describe('fillRight / copyToMonths', () => {
  const cells = new Map([
    [key(R, START, 'debit'), 1_500_000 * PESO],
    [key(R, START, 'credit'), 200_000 * PESO],
  ]);

  it('fillRight desde Débito rellena solo Débito hasta el último mes', () => {
    const changes = fillRight(R, START, ['debit'], MONTHS, cells);
    expect(changes).toHaveLength(23);
    expect(changes[0]).toEqual({
      rowId: R,
      monthKey: START + 1,
      paymentType: 'debit',
      before: 0,
      after: 1_500_000 * PESO,
    });
    expect(changes[22].monthKey).toBe(START + 23);
    expect(changes.every((c) => c.paymentType === 'debit')).toBe(true);
  });

  it('fillRight desde Crédito solo cambia Crédito', () => {
    const changes = fillRight(R, START, ['credit'], MONTHS, cells);
    expect(changes).toHaveLength(23);
    expect(
      changes.every(
        (c) => c.paymentType === 'credit' && c.after === 200_000 * PESO
      )
    ).toBe(true);
  });

  it('fillRight con ambas subcolumnas usa el valor de origen de cada una', () => {
    const changes = fillRight(R, START, BOTH, [START, START + 1], cells);
    expect(changes).toEqual([
      {
        rowId: R,
        monthKey: START + 1,
        paymentType: 'debit',
        before: 0,
        after: 1_500_000 * PESO,
      },
      {
        rowId: R,
        monthKey: START + 1,
        paymentType: 'credit',
        before: 0,
        after: 200_000 * PESO,
      },
    ]);
  });

  it('fillRight omite celdas que ya valen lo mismo', () => {
    const c = new Map(cells).set(key(R, START + 1), 1_500_000 * PESO);
    expect(fillRight(R, START, ['debit'], MONTHS, c)).toHaveLength(22);
  });

  it('copyToMonths solo toca el rango y la subcolumna elegidos', () => {
    const targets = monthRange(toMonthKey(2027, 6), 6); // jul–dic
    const changes = copyToMonths(R, START, targets, ['credit'], cells);
    expect(changes.map((c) => c.monthKey)).toEqual(targets);
    expect(
      changes.every(
        (c) => c.paymentType === 'credit' && c.after === 200_000 * PESO
      )
    ).toBe(true);
  });

  it('copyToMonths con ambas subcolumnas copia cada una con su valor', () => {
    const changes = copyToMonths(R, START, [START + 1], BOTH, cells);
    expect(changes).toEqual([
      {
        rowId: R,
        monthKey: START + 1,
        paymentType: 'debit',
        before: 0,
        after: 1_500_000 * PESO,
      },
      {
        rowId: R,
        monthKey: START + 1,
        paymentType: 'credit',
        before: 0,
        after: 200_000 * PESO,
      },
    ]);
  });

  it('copyToMonths ignora el mes de origen', () => {
    expect(
      copyToMonths(R, START, [START, START + 1], ['debit'], cells)
    ).toHaveLength(1);
  });
});

describe('applyIncrease (R8)', () => {
  it('+5% simple sobre 1.500.000 → 1.575.000', () => {
    expect(applyIncrease(1_500_000 * PESO, 500, 1)).toBe(1_575_000 * PESO);
  });
  it('+5% compuesto k=2 sobre 1.000.000 → 1.102.500', () => {
    expect(applyIncrease(1_000_000 * PESO, 500, 2)).toBe(1_102_500 * PESO);
  });
  it('−100% → 0 y 0 sigue en 0', () => {
    expect(applyIncrease(1_000_000 * PESO, -10000, 1)).toBe(0);
    expect(applyIncrease(0, 500, 3)).toBe(0);
  });
  it('redondea la mitad hacia arriba al peso (10 × 1,05 = 10,5 → 11)', () => {
    expect(applyIncrease(10 * PESO, 500, 1)).toBe(11 * PESO);
    expect(applyIncrease(10 * PESO, 400, 1)).toBe(10 * PESO); // 10,4 → 10
  });
  it('+1000% multiplica por 11', () => {
    expect(applyIncrease(1000 * PESO, 100000, 1)).toBe(11000 * PESO);
  });
  it('admite 2 decimales de porcentaje (0,01% = 1 bp)', () => {
    expect(applyIncrease(1_000_000 * PESO, 1, 1)).toBe(1_000_100 * PESO);
  });
  it('no supera el máximo de una celda', () => {
    expect(applyIncrease(999_999_999_999 * PESO, 100000, 1)).toBe(
      999_999_999_999 * PESO
    );
  });
});

describe('increaseRow / previewIncreaseFactors', () => {
  const JUL27 = toMonthKey(2027, 6);
  const base = new Map<string, number>();
  for (const mk of MONTHS) base.set(key(R, mk), 1_000_000 * PESO);
  const months30 = monthRange(START, 30); // hasta jun 2029
  const base30 = new Map<string, number>();
  for (const mk of months30) base30.set(key(R, mk), 1_000_000 * PESO);

  it('simple: desde el mes elegido hasta el final, sin tocar los anteriores', () => {
    const ch = increaseRow({
      rowId: R,
      slots: ['debit'],
      startMonthKey: JUL27,
      monthKeys: MONTHS,
      basisPoints: 500,
      repeatEvery12: false,
      cells: base,
    });
    expect(ch.every((c) => c.monthKey >= JUL27)).toBe(true);
    expect(ch).toHaveLength(MONTHS.length - 6);
    expect(ch.every((c) => c.after === 1_050_000 * PESO)).toBe(true);
  });

  it('repetir cada 12 meses compone desde el mes elegido', () => {
    const ch = increaseRow({
      rowId: R,
      slots: ['debit'],
      startMonthKey: JUL27,
      monthKeys: months30,
      basisPoints: 500,
      repeatEvery12: true,
      cells: base30,
    });
    const at = (mk: number) => ch.find((c) => c.monthKey === mk)!.after;
    expect(at(JUL27)).toBe(1_050_000 * PESO);
    expect(at(toMonthKey(2028, 5))).toBe(1_050_000 * PESO);
    expect(at(toMonthKey(2028, 6))).toBe(1_102_500 * PESO);
    expect(at(toMonthKey(2029, 5))).toBe(1_102_500 * PESO);
    expect(ch.some((c) => c.monthKey < JUL27)).toBe(false);
  });

  it('cada subcolumna redondea al peso de forma independiente', () => {
    const cells = new Map([
      [key(R, START, 'debit'), 10 * PESO],
      [key(R, START, 'credit'), 10 * PESO],
      [key(R, START + 1, 'credit'), 3_333 * PESO],
    ]);
    const ch = increaseRow({
      rowId: R,
      slots: BOTH,
      startMonthKey: START,
      monthKeys: [START, START + 1],
      basisPoints: 500,
      repeatEvery12: false,
      cells,
    });
    expect(ch).toEqual([
      {
        rowId: R,
        monthKey: START,
        paymentType: 'debit',
        before: 10 * PESO,
        after: 11 * PESO,
      },
      {
        rowId: R,
        monthKey: START,
        paymentType: 'credit',
        before: 10 * PESO,
        after: 11 * PESO,
      },
      {
        rowId: R,
        monthKey: START + 1,
        paymentType: 'credit',
        before: 3_333 * PESO,
        after: 3_500 * PESO,
      },
    ]);
  });

  it('el incremento sobre Crédito no toca Débito', () => {
    const cells = new Map([
      [key(R, START, 'debit'), 100 * PESO],
      [key(R, START, 'credit'), 200 * PESO],
    ]);
    const ch = increaseRow({
      rowId: R,
      slots: ['credit'],
      startMonthKey: START,
      monthKeys: [START],
      basisPoints: 1000,
      repeatEvery12: false,
      cells,
    });
    expect(ch).toEqual([
      {
        rowId: R,
        monthKey: START,
        paymentType: 'credit',
        before: 200 * PESO,
        after: 220 * PESO,
      },
    ]);
  });

  it('celdas en 0 no generan cambios', () => {
    expect(
      increaseRow({
        rowId: R,
        slots: ['debit'],
        startMonthKey: START,
        monthKeys: MONTHS,
        basisPoints: 500,
        repeatEvery12: false,
        cells: new Map(),
      })
    ).toEqual([]);
  });

  it('vista previa de factores por tramo', () => {
    expect(
      previewIncreaseFactors({
        startMonthKey: JUL27,
        lastMonthKey: START + 29,
        basisPoints: 500,
        repeatEvery12: true,
      })
    ).toEqual(['jul 2027–jun 2028 ×1,05', 'jul 2028–jun 2029 ×1,1025']);
  });

  it('vista previa sin repetir: un solo tramo', () => {
    expect(
      previewIncreaseFactors({
        startMonthKey: JUL27,
        lastMonthKey: START + 23,
        basisPoints: 500,
        repeatEvery12: false,
      })
    ).toEqual(['jul 2027–dic 2028 ×1,05']);
  });
});

describe('duplicateMonth / clearMonth', () => {
  const A = 'a';
  const B = 'b-hidden';
  const cells = new Map([
    [key(A, START, 'debit'), 100 * PESO],
    [key(A, START, 'credit'), 30 * PESO],
    [key(B, START, 'credit'), 50 * PESO],
    [key(A, START + 1, 'debit'), 7 * PESO],
  ]);

  it('duplicateMonth copia débito y crédito de todas las filas, incluidas las ocultas', () => {
    const ch = duplicateMonth(START, START + 2, [A, B], cells, MONTHS);
    expect(ch).toEqual([
      {
        rowId: A,
        monthKey: START + 2,
        paymentType: 'debit',
        before: 0,
        after: 100 * PESO,
      },
      {
        rowId: A,
        monthKey: START + 2,
        paymentType: 'credit',
        before: 0,
        after: 30 * PESO,
      },
      {
        rowId: B,
        monthKey: START + 2,
        paymentType: 'credit',
        before: 0,
        after: 50 * PESO,
      },
    ]);
  });

  it('duplicateMonth sobre un mes con datos registra el before y vacía lo que el origen no tiene', () => {
    const ch = duplicateMonth(START, START + 1, [A], cells, MONTHS);
    expect(ch).toEqual([
      {
        rowId: A,
        monthKey: START + 1,
        paymentType: 'debit',
        before: 7 * PESO,
        after: 100 * PESO,
      },
      {
        rowId: A,
        monthKey: START + 1,
        paymentType: 'credit',
        before: 0,
        after: 30 * PESO,
      },
    ]);
  });

  it('duplicateMonth no crea meses fuera del plan', () => {
    expect(duplicateMonth(START, START + 99, [A, B], cells, MONTHS)).toEqual(
      []
    );
  });

  it('clearMonth pone en 0 ambas subcolumnas con valor, incluidas ocultas', () => {
    expect(clearMonth(START, [A, B], cells)).toEqual([
      {
        rowId: A,
        monthKey: START,
        paymentType: 'debit',
        before: 100 * PESO,
        after: 0,
      },
      {
        rowId: A,
        monthKey: START,
        paymentType: 'credit',
        before: 30 * PESO,
        after: 0,
      },
      {
        rowId: B,
        monthKey: START,
        paymentType: 'credit',
        before: 50 * PESO,
        after: 0,
      },
    ]);
  });

  it('límite de 120 meses al duplicar al siguiente', () => {
    expect(canDuplicateToNext(119)).toBe(true);
    expect(canDuplicateToNext(120)).toBe(false);
  });
});

describe('relleno con tirador', () => {
  const E1 = 'e1';
  const E2 = 'e2';
  const E3 = 'e3';
  const INC = 'inc';
  const rows = [
    { id: E1, section: 'expense' as const },
    { id: E2, section: 'expense' as const },
    { id: INC, section: 'income' as const },
  ];
  const FEB = START + 1;
  const MAR = START + 2;
  const APR = START + 3;
  const ANY_YEAR_END = START + 11; // dic 2027
  const base = {
    rows,
    planMonthKeys: MONTHS,
    collapsedYears: [] as number[],
    paymentView: 'split' as const,
  };
  const cellOf = (id: string, mk: number, pt: 'debit' | 'credit', v: number) =>
    [key(id, mk, pt), v * PESO] as const;
  const change = (
    rowId: string,
    monthKey: number,
    paymentType: 'debit' | 'credit',
    before: number,
    after: number
  ) => ({
    rowId,
    monthKey,
    paymentType,
    before: before * PESO,
    after: after * PESO,
  });

  it('una celda de Crédito rellena solo Crédito', () => {
    const cells = new Map([
      cellOf(E1, START, 'credit', 70),
      cellOf(E1, START, 'debit', 10),
    ]);
    const plan = planFill({
      ...base,
      cells,
      source: {
        kind: 'range',
        rowIds: [E1],
        positions: [{ monthKey: START, slot: 'credit' }],
      },
      lastSelectedMonthKey: START,
      dropMonthKey: MAR,
    });
    expect(plan).toEqual({
      changes: [
        change(E1, FEB, 'credit', 0, 70),
        change(E1, MAR, 'credit', 0, 70),
      ],
      targetMonthKeys: [FEB, MAR],
      collapsedChanged: 0,
    });
  });

  it('un rango de 3 filas copia el valor propio de cada fila', () => {
    const cells = new Map([
      cellOf(E1, START, 'debit', 1),
      cellOf(E2, START, 'debit', 2),
      cellOf(INC, START, 'debit', 3),
    ]);
    const plan = planFill({
      ...base,
      cells,
      source: {
        kind: 'range',
        rowIds: [E1, E2, INC],
        positions: [{ monthKey: START, slot: 'debit' }],
      },
      lastSelectedMonthKey: START,
      dropMonthKey: FEB,
    });
    expect(plan).toEqual({
      changes: [
        change(E1, FEB, 'debit', 0, 1),
        change(E2, FEB, 'debit', 0, 2),
        change(INC, FEB, 'debit', 0, 3),
      ],
      targetMonthKeys: [FEB],
      collapsedChanged: 0,
    });
  });

  it('un mes completo rellena ambas subcolumnas de cada fila enfocable', () => {
    const cells = new Map([
      cellOf(E1, START, 'debit', 1),
      cellOf(E1, START, 'credit', 2),
      cellOf(INC, START, 'debit', 5),
      cellOf(E2, START, 'credit', 4),
    ]);
    const plan = planFill({
      ...base,
      cells,
      source: { kind: 'month', monthKey: START },
      lastSelectedMonthKey: START,
      dropMonthKey: FEB,
    });
    expect(plan).toEqual({
      changes: [
        change(E1, FEB, 'debit', 0, 1),
        change(E1, FEB, 'credit', 0, 2),
        change(E2, FEB, 'credit', 0, 4),
        change(INC, FEB, 'debit', 0, 5),
      ],
      targetMonthKeys: [FEB],
      collapsedChanged: 0,
    });
    const total = planFill({
      ...base,
      paymentView: 'total',
      cells,
      source: { kind: 'month', monthKey: START },
      lastSelectedMonthKey: START,
      dropMonthKey: FEB,
    });
    expect(total.changes).toEqual(plan.changes);
  });

  it('Crédito ene → Débito feb: cada subcolumna usa su origen y los destinos empiezan en mar', () => {
    const cells = new Map([
      cellOf(E1, START, 'credit', 9),
      cellOf(E1, FEB, 'debit', 4),
      cellOf(E1, FEB, 'credit', 77),
    ]);
    const source = {
      kind: 'range' as const,
      rowIds: [E1],
      positions: [
        { monthKey: START, slot: 'credit' as const },
        { monthKey: FEB, slot: 'debit' as const },
      ],
    };
    expect(fillSourcesFromSelection(source, rows, 'split')).toEqual([
      { rowId: E1, paymentType: 'debit', sourceMonthKey: FEB },
      { rowId: E1, paymentType: 'credit', sourceMonthKey: START },
    ]);
    const plan = planFill({
      ...base,
      cells,
      source,
      lastSelectedMonthKey: FEB,
      dropMonthKey: MAR,
    });
    expect(plan).toEqual({
      changes: [
        change(E1, MAR, 'debit', 0, 4),
        change(E1, MAR, 'credit', 0, 9),
      ],
      targetMonthKeys: [MAR],
      collapsedChanged: 0,
    });
  });

  it('la subcolumna Total aporta ambos tipos de pago desde su propio origen', () => {
    const cells = new Map([
      cellOf(E1, START, 'debit', 3),
      cellOf(E1, START, 'credit', 6),
    ]);
    const plan = planFill({
      ...base,
      paymentView: 'total',
      cells,
      source: {
        kind: 'range',
        rowIds: [E1],
        positions: [{ monthKey: START, slot: 'total' }],
      },
      lastSelectedMonthKey: START,
      dropMonthKey: FEB,
    });
    expect(plan.changes).toEqual([
      change(E1, FEB, 'debit', 0, 3),
      change(E1, FEB, 'credit', 0, 6),
    ]);
  });

  it('omite filas que no están en la lista enfocable (ocultas, colapsadas, agregadas)', () => {
    const cells = new Map([
      cellOf(E1, START, 'debit', 1),
      cellOf(E3, START, 'debit', 8),
    ]);
    const plan = planFill({
      ...base,
      cells,
      source: { kind: 'month', monthKey: START },
      lastSelectedMonthKey: START,
      dropMonthKey: FEB,
    });
    expect(plan.changes).toEqual([change(E1, FEB, 'debit', 0, 1)]);
    const range = planFill({
      ...base,
      cells,
      source: {
        kind: 'range',
        rowIds: [E1, E3],
        positions: [{ monthKey: START, slot: 'debit' }],
      },
      lastSelectedMonthKey: START,
      dropMonthKey: FEB,
    });
    expect(range.changes).toEqual([change(E1, FEB, 'debit', 0, 1)]);
  });

  it('incluye los meses de años colapsados y los cuenta aparte', () => {
    const cells = new Map([cellOf(E1, ANY_YEAR_END, 'debit', 5)]);
    const plan = planFill({
      ...base,
      cells,
      collapsedYears: [2028],
      source: {
        kind: 'range',
        rowIds: [E1],
        positions: [{ monthKey: ANY_YEAR_END, slot: 'debit' }],
      },
      lastSelectedMonthKey: ANY_YEAR_END,
      dropMonthKey: ANY_YEAR_END + 3,
    });
    expect(plan).toEqual({
      changes: [
        change(E1, ANY_YEAR_END + 1, 'debit', 0, 5),
        change(E1, ANY_YEAR_END + 2, 'debit', 0, 5),
        change(E1, ANY_YEAR_END + 3, 'debit', 0, 5),
      ],
      targetMonthKeys: [ANY_YEAR_END + 1, ANY_YEAR_END + 2, ANY_YEAR_END + 3],
      collapsedChanged: 3,
    });
  });

  it('solo cambian las celdas que difieren y un origen vacío copia 0', () => {
    const cells = new Map([
      cellOf(E1, FEB, 'debit', 5),
      cellOf(E1, MAR, 'debit', 0),
    ]);
    const plan = planFill({
      ...base,
      cells,
      source: {
        kind: 'range',
        rowIds: [E1],
        positions: [{ monthKey: START, slot: 'debit' }],
      },
      lastSelectedMonthKey: START,
      dropMonthKey: APR,
    });
    expect(plan).toEqual({
      changes: [change(E1, FEB, 'debit', 5, 0)],
      targetMonthKeys: [FEB, MAR, APR],
      collapsedChanged: 0,
    });
  });

  it('origen vacío sobre destinos vacíos no genera cambios', () => {
    const plan = planFill({
      ...base,
      cells: new Map(),
      source: { kind: 'month', monthKey: START },
      lastSelectedMonthKey: START,
      dropMonthKey: APR,
    });
    expect(plan).toEqual({
      changes: [],
      targetMonthKeys: [FEB, MAR, APR],
      collapsedChanged: 0,
    });
  });

  it('soltar a la izquierda o sobre el origen no cambia nada', () => {
    const cells = new Map([cellOf(E1, FEB, 'debit', 5)]);
    const source = { kind: 'month' as const, monthKey: FEB };
    const expected = { changes: [], targetMonthKeys: [], collapsedChanged: 0 };
    expect(
      planFill({
        ...base,
        cells,
        source,
        lastSelectedMonthKey: FEB,
        dropMonthKey: FEB,
      })
    ).toEqual(expected);
    expect(
      planFill({
        ...base,
        cells,
        source,
        lastSelectedMonthKey: FEB,
        dropMonthKey: null,
      })
    ).toEqual(expected);
  });

  it('fillToEnd rellena hasta el último mes del plan', () => {
    const cells = new Map([cellOf(E1, START, 'debit', 2)]);
    const plan = fillToEnd({
      ...base,
      cells,
      source: {
        kind: 'range',
        rowIds: [E1],
        positions: [{ monthKey: START, slot: 'debit' }],
      },
      lastSelectedMonthKey: START,
    });
    expect(plan.targetMonthKeys).toEqual(MONTHS.slice(1));
    expect(plan.changes).toHaveLength(23);
    expect(plan.changes[22]).toEqual(change(E1, MONTHS[23], 'debit', 0, 2));
  });

  describe('resolveDropMonth', () => {
    const last = MONTHS[23];
    it('un mes se resuelve a sí mismo', () => {
      expect(resolveDropMonth({ kind: 'month', monthKey: MAR }, MONTHS)).toBe(
        MAR
      );
    });
    it('la columna de un año cae en su último mes del plan', () => {
      expect(resolveDropMonth({ kind: 'year', year: 2027 }, MONTHS)).toBe(
        ANY_YEAR_END
      );
      expect(resolveDropMonth({ kind: 'year', year: 2028 }, MONTHS)).toBe(last);
    });
    it('Total/Promedio o un mes fuera del plan caen en el último mes', () => {
      expect(resolveDropMonth({ kind: 'summary' }, MONTHS)).toBe(last);
      expect(
        resolveDropMonth({ kind: 'month', monthKey: last + 5 }, MONTHS)
      ).toBe(last);
    });
    it('a la izquierda o sobre el origen devuelve null', () => {
      expect(
        resolveDropMonth({ kind: 'month', monthKey: FEB }, MONTHS, FEB)
      ).toBeNull();
      expect(
        resolveDropMonth({ kind: 'month', monthKey: START }, MONTHS, FEB)
      ).toBeNull();
      expect(
        resolveDropMonth({ kind: 'year', year: 2027 }, MONTHS, last)
      ).toBeNull();
      expect(resolveDropMonth({ kind: 'year', year: 2030 }, MONTHS)).toBeNull();
      expect(resolveDropMonth({ kind: 'summary' }, [])).toBeNull();
    });
  });
});

describe('montos negativos (retiros de ahorro)', () => {
  it('applyIncrease conserva el signo y es simétrico', () => {
    expect(applyIncrease(-10 * PESO, 500, 1)).toBe(-11 * PESO);
    expect(applyIncrease(-10 * PESO, 400, 1)).toBe(-10 * PESO);
    expect(applyIncrease(-10 * PESO, -10000, 1)).toBe(0);
    expect(applyIncrease(-999_999_999_999 * PESO, 100000, 1)).toBe(
      -999_999_999_999 * PESO
    );
  });

  it('fillRight copia el retiro con su signo', () => {
    expect(
      fillRight(
        's',
        100,
        ['debit'],
        [100, 101],
        new Map([['s:100:debit', -500]])
      )
    ).toEqual([
      {
        rowId: 's',
        monthKey: 101,
        paymentType: 'debit',
        before: 0,
        after: -500,
      },
    ]);
  });
});
