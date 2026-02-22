import pg from 'pg';
import { describe, it } from 'vitest';

export const TEST_DATABASE_URL =
  process.env.DATABASE_URL ??
  'postgresql://it_agents:it_agents_dev_2026@localhost:5432/it_agents';

async function checkDbAvailable(): Promise<boolean> {
  const pool = new pg.Pool({
    connectionString: TEST_DATABASE_URL,
    connectionTimeoutMillis: 1000,
  });
  try {
    await pool.query('SELECT 1');
    return true;
  } catch {
    return false;
  } finally {
    await pool.end().catch(() => {});
  }
}

export const dbAvailable = await checkDbAvailable();

type SuiteFn = (name: string, fn: () => void) => void;
type TestFn = (name: string, fn: () => void | Promise<void>) => void;

const describeBase = dbAvailable ? describe : describe.skip;
const itBase = dbAvailable ? it : it.skip;

export const describeIfDb: SuiteFn = (name, fn) => describeBase(name, fn);
export const itIfDb: TestFn = (name, fn) => itBase(name, fn);
