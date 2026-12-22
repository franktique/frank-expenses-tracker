import { NextRequest } from 'next/server';
import { cleanupStale } from './helpers';

// Migration routes are loaded by path at run time. The payment split and
// saving withdrawals routes are applied after the base plans route. Test rows are named
// `int-<runId>-…`; rows older than one hour are left by crashed runs, and
// the age limit spares any concurrent run. Every `*.int.test.ts` of this
// feature starts with `import './setup-db';`.
const MIGRATIONS = [
  '@/app/api/migrate-columnar-plans/route',
  '@/app/api/migrate-columnar-payment-split/route',
  '@/app/api/migrate-columnar-saving-withdrawals/route',
  '@/app/api/migrate-columnar-saving-balances/route',
];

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
