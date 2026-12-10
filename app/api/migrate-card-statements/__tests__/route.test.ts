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
  expect(statements()).toHaveLength(3);
  for (const s of statements()) expect(s).toMatch(/^CREATE \w+ IF NOT EXISTS/);
});

it('al devolverse borra solo sus tablas, primero la que depende de la otra', async () => {
  await DELETE();
  expect(statements()).toEqual([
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
