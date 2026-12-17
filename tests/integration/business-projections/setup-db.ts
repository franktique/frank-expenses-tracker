import { sql } from '@/lib/db';
import { POST as migrate } from '@/app/api/migrate-business-projections/route';

// Test rows are named `int-<runId>-…`. Rows older than one hour are left by
// crashed runs; the age limit spares any concurrent run.
beforeAll(async () => {
  const response: Response = await migrate();
  if (response.status >= 400) {
    throw new Error(
      `Test database migration failed with status ${response.status}`
    );
  }

  await sql`
    DELETE FROM business_projection_scenarios
    WHERE name LIKE 'int-%'
      AND updated_at < NOW() - INTERVAL '1 hour'
  `;
});
