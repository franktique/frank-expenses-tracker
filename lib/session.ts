/**
 * Signed sessions. Runs both in the edge middleware and in Node routes, so it
 * only uses Web Crypto.
 *
 * A token is `v1.<expiry>.<signature>`. The signing key mixes SESSION_SECRET
 * with the password, so changing either one closes every open session.
 */
export const SESSION_COOKIE = 'budget_session';
export const SESSION_SECONDS = 30 * 24 * 60 * 60;

const MIN_SECRET_LENGTH = 32;
const encoder = new TextEncoder();

/** null when the server is not configured: nothing can be signed or accepted. */
function signingKey(): string | null {
  const password = process.env.FRANK_PWD;
  let secret = process.env.SESSION_SECRET ?? '';
  if (!secret && process.env.NODE_ENV === 'development') {
    secret = 'development-only-secret-never-in-production';
  }
  if (!password || secret.length < MIN_SECRET_LENGTH) return null;
  return `${secret}\n${password}`;
}

export const isSessionConfigured = () => signingKey() !== null;

async function hmacKey(usage: 'sign' | 'verify'): Promise<CryptoKey | null> {
  const key = signingKey();
  if (!key) return null;
  return crypto.subtle.importKey(
    'raw',
    encoder.encode(key),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    [usage]
  );
}

const toHex = (bytes: ArrayBuffer) =>
  Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');

export async function createSession(now = Date.now()): Promise<string> {
  const key = await hmacKey('sign');
  if (!key) throw new Error('SESSION_SECRET or FRANK_PWD is not configured');
  const payload = `v1.${Math.floor(now / 1000) + SESSION_SECONDS}`;
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(payload)
  );
  return `${payload}.${toHex(signature)}`;
}

export async function isValidSession(
  token: string | null | undefined,
  now = Date.now()
): Promise<boolean> {
  const match = /^(v1\.(\d{1,12}))\.([0-9a-f]{64})$/.exec(token ?? '');
  if (!match) return false;
  const [, payload, expiry, hex] = match;
  if (Number(expiry) * 1000 <= now) return false;
  const key = await hmacKey('verify');
  if (!key) return false;
  const signature = Uint8Array.from(hex.match(/../g)!, (h) => parseInt(h, 16));
  // verify compares in constant time.
  return crypto.subtle.verify('HMAC', key, signature, encoder.encode(payload));
}
