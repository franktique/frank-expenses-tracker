import {
  applyIncrease,
  canDuplicateToNext,
  clearMonth,
  copyToMonths,
  duplicateMonth,
  fillRight,
  increaseRow,
  previewIncreaseFactors,
} from '../fill-actions';
import { monthRange, toMonthKey } from '../months';

const PESO = 100; // centavos por peso
const START = toMonthKey(2027, 0);
const MONTHS = monthRange(START, 24); // ene 2027 – dic 2028
const R = 'row-1';
const key = (row: string, mk: number) => `${row}:${mk}`;

describe('fillRight / copyToMonths', () => {
  const cells = new Map([[key(R, START), 1_500_000 * PESO]]);

  it('fillRight rellena hasta el último mes', () => {
    const changes = fillRight(R, START, MONTHS, cells);
    expect(changes).toHaveLength(23);
    expect(changes[0]).toEqual({
      rowId: R,
      monthKey: START + 1,
      before: 0,
      after: 1_500_000 * PESO,
    });
    expect(changes[22].monthKey).toBe(START + 23);
  });

  it('fillRight omite celdas que ya valen lo mismo', () => {
    const c = new Map(cells).set(key(R, START + 1), 1_500_000 * PESO);
    expect(fillRight(R, START, MONTHS, c)).toHaveLength(22);
  });

  it('copyToMonths solo toca el rango elegido', () => {
    const targets = monthRange(toMonthKey(2027, 6), 6); // jul–dic
    const changes = copyToMonths(R, START, targets, cells);
    expect(changes.map((c) => c.monthKey)).toEqual(targets);
    expect(changes.every((c) => c.after === 1_500_000 * PESO)).toBe(true);
  });

  it('copyToMonths ignora el mes de origen', () => {
    expect(copyToMonths(R, START, [START, START + 1], cells)).toHaveLength(1);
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

  it('celdas en 0 no generan cambios', () => {
    expect(
      increaseRow({
        rowId: R,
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
    [key(A, START), 100 * PESO],
    [key(B, START), 50 * PESO],
    [key(A, START + 1), 7 * PESO],
  ]);

  it('duplicateMonth copia todas las filas, incluidas las ocultas', () => {
    const ch = duplicateMonth(START, START + 2, [A, B], cells, MONTHS);
    expect(ch).toEqual([
      { rowId: A, monthKey: START + 2, before: 0, after: 100 * PESO },
      { rowId: B, monthKey: START + 2, before: 0, after: 50 * PESO },
    ]);
  });

  it('duplicateMonth sobre un mes con datos registra el before', () => {
    const ch = duplicateMonth(START, START + 1, [A, B], cells, MONTHS);
    expect(ch[0]).toEqual({
      rowId: A,
      monthKey: START + 1,
      before: 7 * PESO,
      after: 100 * PESO,
    });
  });

  it('duplicateMonth no crea meses fuera del plan', () => {
    expect(duplicateMonth(START, START + 99, [A, B], cells, MONTHS)).toEqual(
      []
    );
  });

  it('clearMonth pone en 0 todas las filas con valor, incluidas ocultas', () => {
    expect(clearMonth(START, [A, B], cells)).toEqual([
      { rowId: A, monthKey: START, before: 100 * PESO, after: 0 },
      { rowId: B, monthKey: START, before: 50 * PESO, after: 0 },
    ]);
  });

  it('límite de 120 meses al duplicar al siguiente', () => {
    expect(canDuplicateToNext(119)).toBe(true);
    expect(canDuplicateToNext(120)).toBe(false);
  });
});
