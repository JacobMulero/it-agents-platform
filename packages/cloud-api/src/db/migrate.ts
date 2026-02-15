import pg from 'pg';
import fs from 'node:fs';
import path from 'node:path';

export interface MigrateOptions {
  migrationsDir: string;
  migrationsTable?: string;
}

export async function runMigrations(
  pool: pg.Pool,
  options: MigrateOptions,
): Promise<string[]> {
  const { migrationsDir, migrationsTable = '_migrations' } = options;

  const client = await pool.connect();
  try {
    // Advisory lock to prevent concurrent migrations
    await client.query('SELECT pg_advisory_lock(728379)');

    try {
      // Create migrations table if it doesn't exist
      await client.query(`
        CREATE TABLE IF NOT EXISTS ${migrationsTable} (
          id SERIAL PRIMARY KEY,
          name VARCHAR(255) NOT NULL UNIQUE,
          applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);

      // Get already applied migrations
      const appliedRes = await client.query(
        `SELECT name FROM ${migrationsTable} ORDER BY name`,
      );
      const applied = new Set(appliedRes.rows.map((r) => r.name));

      // Read migration files from directory
      const files = fs
        .readdirSync(migrationsDir)
        .filter((f) => f.endsWith('.sql'))
        .sort();

      // Apply pending migrations
      const newlyApplied: string[] = [];

      for (const file of files) {
        if (applied.has(file)) continue;

        const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf-8');

        await client.query('BEGIN');
        try {
          await client.query(sql);
          await client.query(
            `INSERT INTO ${migrationsTable} (name) VALUES ($1)`,
            [file],
          );
          await client.query('COMMIT');
          newlyApplied.push(file);
        } catch (error) {
          await client.query('ROLLBACK');
          throw new Error(
            `Migration ${file} failed: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }

      return newlyApplied;
    } finally {
      await client.query('SELECT pg_advisory_unlock(728379)');
    }
  } finally {
    client.release();
  }
}
