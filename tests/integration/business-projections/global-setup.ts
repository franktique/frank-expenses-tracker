import { config } from 'dotenv';
import path from 'path';
import { assertTestDatabase } from '../../shared/test-db-guard';

// Runs in Jest's parent process: setupFiles and moduleNameMapper do not apply.
// It must not import app code or touch the database.
export default async function globalSetup(): Promise<void> {
  config({ path: path.resolve(process.cwd(), '.env.local') });
  assertTestDatabase(
    process.env.TEST_DATABASE_URL,
    process.env.DATABASE_URL_NEW
  );
  process.env.DATABASE_URL_NEW = process.env.TEST_DATABASE_URL;
}
