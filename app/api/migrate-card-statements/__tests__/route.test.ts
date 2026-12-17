/**
 * @jest-environment node
 */
const mockSql = jest.fn();
jest.mock('@/lib/db', () => ({
  sql: (...args: unknown[]) => mockSql(...args),
}));

import { DELETE, POST } from '../route';

const statements = () =>
  mockSql.mock.calls.map(([strings]) =>
    (strings as string[]).join('?').replace(/\s+/g, ' ').trim()
  );

beforeEach(() => mockSql.mockReset().mockResolvedValue([]));

it('crea las tablas sin dañar las que ya estén', async () => {
  const res = await POST();
  expect(await res.json()).toEqual({ success: true });
  expect(statements()).toHaveLength(4);
  expect(
    statements().map((s) => s.match(/^CREATE \w+ IF NOT EXISTS \w+/)?.[0])
  ).toEqual([
    'CREATE TABLE IF NOT EXISTS card_statements',
    'CREATE INDEX IF NOT EXISTS idx_card_statements_payment',
    'CREATE TABLE IF NOT EXISTS card_statement_decisions',
    'CREATE TABLE IF NOT EXISTS card_statement_fixes',
  ]);
});

it('al devolverse borra solo sus tablas, primero la que depende de la otra', async () => {
  await DELETE();
  expect(statements()).toEqual([
    'DROP TABLE IF EXISTS card_statement_fixes',
    'DROP TABLE IF EXISTS card_statement_decisions',
    'DROP TABLE IF EXISTS card_statements',
  ]);
});

it.each([
  ['POST', POST],
  ['DELETE', DELETE],
])('%s avisa si la base falla', async (_n, run) => {
  const logged = jest.spyOn(console, 'error').mockImplementation(() => {});
  mockSql.mockRejectedValue(new Error('sin permiso'));
  const res = await run();
  expect(res.status).toBe(500);
  expect(await res.json()).toEqual({ success: false, message: 'sin permiso' });
  logged.mockRestore();
});
