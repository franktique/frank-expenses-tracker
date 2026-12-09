/**
 * @jest-environment node
 */
import { POST } from '../route';
import { isValidSession } from '@/lib/session';
import { clearAttempts, registerAttempt } from '@/lib/login-attempts';

jest.mock('@/lib/login-attempts', () => ({
  registerAttempt: jest.fn(),
  clearAttempts: jest.fn(),
}));

const login = (body: unknown, headers: Record<string, string> = {}) =>
  POST(
    new Request('http://localhost/api/auth/login', {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    })
  );

beforeEach(() => {
  process.env.SESSION_SECRET = 'a'.repeat(40);
  process.env.FRANK_PWD = 'right';
  jest.mocked(registerAttempt).mockResolvedValue(true);
  jest.mocked(clearAttempts).mockClear();
});

it('gives the browser an httpOnly cookie and never shows the token', async () => {
  const response = await login({ password: 'right' });
  const cookie = response.headers.get('set-cookie')!;
  expect(cookie).toMatch(/HttpOnly/i);
  expect(cookie).toMatch(/SameSite=strict/i);
  expect(await isValidSession(/budget_session=([^;]+)/.exec(cookie)![1])).toBe(
    true
  );
  expect(await response.json()).toEqual({ success: true });
  expect(clearAttempts).toHaveBeenCalled();
});

it('gives the mobile app the token', async () => {
  const response = await login({ password: 'right' }, { 'X-Client': 'mobile' });
  expect(response.headers.get('set-cookie')).toBeNull();
  expect(await isValidSession((await response.json()).token)).toBe(true);
});

it.each([
  [{ password: 'wrong' }, 401],
  [{ password: ['right'] }, 400],
  [{}, 400],
  [null, 400],
])('refuses %j with %i and no session', async (body, status) => {
  const response = await login(body, { 'X-Client': 'mobile' });
  expect(response.status).toBe(status);
  expect(response.headers.get('set-cookie')).toBeNull();
  expect((await response.json()).token).toBeUndefined();
});

it('refuses even the right password once blocked', async () => {
  jest.mocked(registerAttempt).mockResolvedValue(false);
  expect((await login({ password: 'right' })).status).toBe(429);
});
