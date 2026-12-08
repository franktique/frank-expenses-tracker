/**
 * @jest-environment node
 */
import { centsToDecimalString, formatCop, parseDecimalToCents } from '../money';

const norm = (s: string) => s.replace(/[\s ]/g, ' ');

describe('parseDecimalToCents', () => {
  it('convierte sin pasar por parseFloat', () => {
    expect(parseDecimalToCents('1250000.50')).toBe(125000050);
    expect(parseDecimalToCents('0.1')).toBe(10);
    expect(parseDecimalToCents('0.07')).toBe(7);
    expect(parseDecimalToCents('15')).toBe(1500);
    expect(parseDecimalToCents('0')).toBe(0);
    expect(parseDecimalToCents('999999999999')).toBe(99999999999900);
  });

  it('rechaza más de 2 decimales, negativos, vacíos y > máximo', () => {
    expect(parseDecimalToCents('1.234')).toBeNull();
    expect(parseDecimalToCents('-1')).toBeNull();
    expect(parseDecimalToCents('')).toBeNull();
    expect(parseDecimalToCents('abc')).toBeNull();
    expect(parseDecimalToCents('1e3')).toBeNull();
    expect(parseDecimalToCents('1000000000000')).toBeNull();
  });

  it('acepta negativos solo con allowNegative (saldo inicial)', () => {
    expect(parseDecimalToCents('-500.25', { allowNegative: true })).toBe(
      -50025
    );
    expect(parseDecimalToCents('-1000000000000', { allowNegative: true })).toBe(
      null
    );
  });
});

describe('centsToDecimalString', () => {
  it('formatea centavos como string decimal', () => {
    expect(centsToDecimalString(125000050)).toBe('1250000.50');
    expect(centsToDecimalString(1500)).toBe('15');
    expect(centsToDecimalString(7)).toBe('0.07');
    expect(centsToDecimalString(10)).toBe('0.10');
    expect(centsToDecimalString(0)).toBe('0');
    expect(centsToDecimalString(-50025)).toBe('-500.25');
  });

  it('es inversa de parseDecimalToCents', () => {
    for (const s of ['0', '0.01', '12.30', '999999999999']) {
      const cents = parseDecimalToCents(s)!;
      expect(parseDecimalToCents(centsToDecimalString(cents))).toBe(cents);
    }
  });
});

describe('formatCop', () => {
  it('sin decimales cuando el monto es entero', () => {
    expect(norm(formatCop(125000000))).toBe('$ 1.250.000');
    expect(norm(formatCop(0))).toBe('$ 0');
  });

  it('con 2 decimales cuando no es entero', () => {
    expect(norm(formatCop(125000050))).toBe('$ 1.250.000,50');
  });

  it('acepta bigint sin pérdida de precisión', () => {
    const big = BigInt('1200000000000000000'); // > 2^53 centavos
    expect(norm(formatCop(big))).toBe('$ 12.000.000.000.000.000');
    expect(norm(formatCop(BigInt(-125000000)))).toMatch(/-\s?\$? ?1\.250\.000/);
  });
});
