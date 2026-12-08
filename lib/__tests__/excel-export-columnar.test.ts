import * as XLSX from 'xlsx';
import {
  applyCurrencyFormat,
  generateColumnarPlanExcel,
  generateColumnarPlanFilename,
} from '../excel-export-utils';
import { buildExportModel } from '../columnar-plan/export-model';
import { monthRange, toMonthKey } from '../columnar-plan/months';
import type { ColumnarRow } from '@/types/columnar-plan';

const mk = (id: string, section: ColumnarRow['section'], name: string) =>
  ({
    id,
    section,
    name,
    categoryId: null,
    categoryDeleted: false,
    subgroupId: null,
    displayOrder: 0,
    isHidden: false,
  }) as ColumnarRow;

const MONTHS = monthRange(toMonthKey(2027, 0), 2);
const model = () =>
  buildExportModel({
    planName: 'Plan',
    monthKeys: MONTHS,
    rows: [mk('i', 'income', 'Salario'), mk('g', 'expense', 'Arriendo')],
    subgroups: [],
    cells: new Map([
      [`i:${MONTHS[0]}`, 1_000_00],
      [`g:${MONTHS[1]}`, 250_50],
    ]),
    initialBalanceCents: 500_00,
  });

describe('generateColumnarPlanExcel', () => {
  it('produce una sola hoja con encabezados y celdas numéricas', () => {
    const wb = generateColumnarPlanExcel(model());
    expect(wb.SheetNames).toHaveLength(1);
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1 });
    expect(rows[0]).toEqual([
      'Concepto',
      'ene 2027',
      'feb 2027',
      'Total 2027',
      'Total',
      'Promedio',
    ]);
    expect(rows[1][0]).toBe('Saldo inicial (antes de ene 2027)');
    expect(rows[1][1]).toBe(500);
  });

  it('nunca escribe fórmulas y aplica el formato "$"#,##0 a los números', () => {
    const wb = generateColumnarPlanExcel(model());
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const numeric = Object.entries(sheet).filter(
      ([addr, c]) => !addr.startsWith('!') && (c as XLSX.CellObject).t === 'n'
    );
    expect(numeric.length).toBeGreaterThan(5);
    for (const [, cell] of numeric) {
      const c = cell as XLSX.CellObject;
      expect(c.f).toBeUndefined();
      expect(c.z).toBe('"$"#,##0');
    }
  });

  it('las celdas vacías no se escriben como 0 numérico', () => {
    const wb = generateColumnarPlanExcel(model());
    const sheet = wb.Sheets[wb.SheetNames[0]];
    // Fila 2 (Saldo inicial): feb 2027, Total 2027, Total y Promedio vacíos.
    for (const addr of ['C2', 'D2', 'E2', 'F2']) {
      const cell = sheet[addr] as XLSX.CellObject | undefined;
      expect(cell === undefined || cell.t !== 'n').toBe(true);
    }
    // Filas de saldo: Promedio vacío (última fila, columna F).
    const lastRow = XLSX.utils.decode_range(sheet['!ref']!).e.r + 1;
    const avg = sheet[`F${lastRow}`] as XLSX.CellObject | undefined;
    expect(avg === undefined || avg.t !== 'n').toBe(true);
  });
});

describe('applyCurrencyFormat', () => {
  it('se exporta y formatea celdas numéricas', () => {
    const sheet: XLSX.WorkSheet = { A1: { t: 'n', v: 5 } };
    applyCurrencyFormat(sheet, 'A1');
    expect(sheet.A1.z).toBe('"$"#,##0');
  });
});

describe('generateColumnarPlanFilename', () => {
  it('<nombre>-YYYY-MM_YYYY-MM.xlsx', () => {
    expect(generateColumnarPlanFilename('Proyección 2027', 24324, 24347)).toBe(
      'Proyección 2027-2027-01_2028-12.xlsx'
    );
  });

  it('sanea caracteres inválidos y de control, y colapsa espacios', () => {
    expect(
      generateColumnarPlanFilename(
        'a/b\\c:d*e?f"g<h>i|j\u0001k   l',
        24324,
        24324
      )
    ).toBe('a-b-c-d-e-f-g-h-i-j-k l-2027-01_2027-01.xlsx');
  });

  it('recorta la base a 80 caracteres', () => {
    const name = generateColumnarPlanFilename('x'.repeat(100), 24324, 24335);
    expect(name).toBe(`${'x'.repeat(80)}-2027-01_2027-12.xlsx`);
  });
});
