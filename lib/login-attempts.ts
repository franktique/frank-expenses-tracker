import { sql } from '@/lib/db';

const WINDOW_MINUTES = 15;
const MAX_PER_IP = 5;
/** Caps someone who rotates addresses. Open sessions are not affected. */
const MAX_TOTAL = 100;

async function ensureTable() {
  await sql`
    CREATE TABLE IF NOT EXISTS login_attempts (
      id BIGSERIAL PRIMARY KEY,
      ip TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
}

/**
 * Counts this attempt and says whether it may go on. The row is written before
 * counting so that parallel guesses cannot slip under the limit.
 */
export async function registerAttempt(ip: string): Promise<boolean> {
  try {
    // There is no session yet, so no migration route could be called first.
    await ensureTable();
    await sql`
      DELETE FROM login_attempts WHERE created_at < NOW() - INTERVAL '1 day'
    `;
    const [{ id }] = await sql`
      INSERT INTO login_attempts (ip) VALUES (${ip}) RETURNING id
    `;
    const [count] = await sql`
      SELECT COUNT(*) FILTER (WHERE ip = ${ip})::int AS mine,
             COUNT(*)::int AS total
      FROM login_attempts
      WHERE created_at > NOW() - make_interval(mins => ${WINDOW_MINUTES}::int)
    `;
    if (count.mine <= MAX_PER_IP && count.total <= MAX_TOTAL) return true;
    // A rejected try does not extend the wait.
    await sql`DELETE FROM login_attempts WHERE id = ${id}`;
    return false;
  } catch (error) {
    // Without a database there is no data to steal, and /setup needs a login.
    console.error('Login attempts could not be counted:', error);
    return true;
  }
}

export async function clearAttempts(ip: string): Promise<void> {
  try {
    await sql`DELETE FROM login_attempts WHERE ip = ${ip}`;
  } catch (error) {
    console.error('Login attempts could not be cleared:', error);
  }
}
