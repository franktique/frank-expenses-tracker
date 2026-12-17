/**
 * @jest-environment node
 */
import { NextRequest } from 'next/server';
import { middleware } from '@/middleware';
import { SESSION_SECONDS, createSession, isValidSession } from '@/lib/session';

const env = process.env as Record<string, string | undefined>;

beforeEach(() => {
  env.SESSION_SECRET = 'a'.repeat(40);
  env.FRANK_PWD = 'a long test password';
});

const call = (
  path: string,
  headers: Record<string, string> = {},
  method = 'GET'
) =>
  middleware(new NextRequest(`http://localhost${path}`, { method, headers }));
const passes = (r: Response) => r.headers.get('x-middleware-next') === '1';

describe('session token', () => {
  it('is valid until it expires', async () => {
    const now = Date.now();
    const token = await createSession(now);
    expect(await isValidSession(token, now)).toBe(true);
    expect(await isValidSession(token, now + SESSION_SECONDS * 1000)).toBe(
      false
    );
  });

  it('rejects a changed expiry, a changed signature and junk', async () => {
    const token = await createSession();
    const [v, expiry, signature] = token.split('.');
    const flipped = (signature[0] === '0' ? '1' : '0') + signature.slice(1);
    for (const bad of [
      `${v}.${Number(expiry) + 1}.${signature}`,
      `${v}.${expiry}.${flipped}`,
      `${v}.${expiry}.`,
      `${token}0`,
      'true',
      '',
      undefined,
    ]) {
      expect(await isValidSession(bad)).toBe(false);
    }
  });

  it.each(['SESSION_SECRET', 'FRANK_PWD'])(
    'changing %s closes open sessions',
    async (name) => {
      const token = await createSession();
      env[name] = 'something else entirely, and long enough';
      expect(await isValidSession(token)).toBe(false);
    }
  );
});

describe('API gate', () => {
  it.each([
    '/api/expenses',
    '/api/export/expenses',
    '/api/setup-db',
    '/api/migrate-fondos',
    '/api/auth/login/other',
    '/api/mcp/other',
    '/api/a-route-nobody-wrote-yet',
  ])('refuses %s without a session', async (path) => {
    const response = await call(path);
    expect(response.status).toBe(401);
    expect(response.headers.get('X-Session-Required')).toBe('1');
  });

  const CARD_ROUTES: [string, string][] = [
    ['GET', '/api/debt-obligations/cards'],
    ['POST', '/api/card-statements/fixes'],
    ['DELETE', '/api/card-statements/fixes'],
    ['PUT', '/api/credit-cards/x'],
    ['GET', '/api/migrate-credit-card-limit'],
    ['POST', '/api/migrate-credit-card-limit'],
  ];

  it.each(CARD_ROUTES)(
    'refuses %s %s without a session',
    async (method, path) => {
      const response = await call(path, {}, method);
      expect(response.status).toBe(401);
      expect(response.headers.get('X-Session-Required')).toBe('1');
      expect(await response.json()).toEqual({
        error: 'Tu sesión terminó. Ingresa de nuevo.',
      });
    }
  );

  it.each(CARD_ROUTES)(
    'lets a valid token into %s %s',
    async (method, path) => {
      const token = await createSession();
      expect(
        passes(await call(path, { cookie: `budget_session=${token}` }, method))
      ).toBe(true);
      expect(
        passes(await call(path, { authorization: `Bearer ${token}` }, method))
      ).toBe(true);
    }
  );

  it('lets in a valid cookie or mobile token', async () => {
    const token = await createSession();
    expect(
      passes(await call('/api/expenses', { cookie: `budget_session=${token}` }))
    ).toBe(true);
    expect(
      passes(await call('/api/expenses', { authorization: `Bearer ${token}` }))
    ).toBe(true);
  });

  it('keeps login, logout and mcp reachable', async () => {
    for (const path of ['/api/auth/login', '/api/auth/logout', '/api/mcp']) {
      expect(passes(await call(path, {}, 'POST'))).toBe(true);
    }
  });

  it.each([undefined, 'short'])(
    'refuses all when the secret is %s',
    async (s) => {
      const token = await createSession();
      if (s) env.SESSION_SECRET = s;
      else delete env.SESSION_SECRET;
      const response = await call('/api/expenses', {
        authorization: `Bearer ${token}`,
      });
      expect(response.status).toBe(503);
    }
  );

  it('keeps table-dropping rollbacks off in production', async () => {
    const before = env.NODE_ENV;
    env.NODE_ENV = 'production';
    const headers = { authorization: `Bearer ${await createSession()}` };
    const rollback = await call('/api/migrate-fondos', headers, 'DELETE');
    const migrate = await call('/api/migrate-fondos', headers, 'POST');
    env.NODE_ENV = before;
    expect(rollback.status).toBe(403);
    expect(passes(migrate)).toBe(true);
  });
});
