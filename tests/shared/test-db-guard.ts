interface DatabaseIdentity {
  host: string;
  database: string;
}

function parseDatabaseUrl(url: string): DatabaseIdentity | null {
  try {
    const parsed = new URL(url);
    const [endpoint, ...rest] = parsed.hostname.toLowerCase().split('.');
    return {
      host: [endpoint.replace(/-pooler$/, ''), ...rest].join('.'),
      database: decodeURIComponent(parsed.pathname.replace(/^\//, '')),
    };
  } catch {
    return null;
  }
}

/**
 * Throws unless `testUrl` points at a database other than the real one.
 * Two URLs name the same database when the normalized host (a Neon endpoint
 * without `-pooler`) and the database name match; query strings are ignored.
 */
export function assertTestDatabase(
  testUrl: string | undefined,
  realUrl: string | undefined
): void {
  if (!testUrl || testUrl.trim() === '') {
    throw new Error(
      'TEST_DATABASE_URL is not set. Point it at a dedicated Neon test branch, never at real data.'
    );
  }

  const test = parseDatabaseUrl(testUrl);
  if (!test) {
    throw new Error('TEST_DATABASE_URL is not a valid database URL.');
  }

  if (!realUrl || realUrl.trim() === '') {
    return;
  }

  const real = parseDatabaseUrl(realUrl);
  if (real && real.host === test.host && real.database === test.database) {
    throw new Error(
      'TEST_DATABASE_URL points at the same database as DATABASE_URL_NEW. Use a dedicated test branch.'
    );
  }
}
