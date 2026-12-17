import { NextRequest } from 'next/server';
import { cleanupStale } from './helpers';

// Migration routes are loaded by path at run time: the limit migration route
// is created later in this feature and a literal import would not typecheck
// until then.
const MIGRATIONS = [
  '@/app/api/migrate-credit-card-limit/route',
  '@/app/api/migrate-card-statements/route',
];

// Test rows are named `int-<runId>-…`. Rows older than one hour are left by
// crashed runs; the age limit spares any concurrent run. Every
// `*.int.test.ts` of this feature starts with `import './setup-db';`.
beforeAll(async () => {
  for (const path of MIGRATIONS) {
    const { POST } = await import(path);
    const response: Response = await POST(
      new NextRequest('http://test/api/migrate', { method: 'POST' })
    );
    if (response.status >= 400) {
      throw new Error(
        `Test database migration ${path} failed with status ${response.status}`
      );
    }
  }

  await cleanupStale();
});
