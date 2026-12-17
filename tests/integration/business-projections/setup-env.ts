import { config } from 'dotenv';
import path from 'path';
import { assertTestDatabase } from '../../shared/test-db-guard';

// Runs in every worker before anything imports `@/lib/db`, which reads
// DATABASE_URL_NEW at import time. This file is the source of truth.
config({ path: path.resolve(process.cwd(), '.env.local') });
assertTestDatabase(process.env.TEST_DATABASE_URL, process.env.DATABASE_URL_NEW);
process.env.DATABASE_URL_NEW = process.env.TEST_DATABASE_URL;
