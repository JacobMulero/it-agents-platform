import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import pg from 'pg';
import path from 'node:path';
import fs from 'node:fs';
import os from 'node:os';
import { runMigrations } from '../../db/migrate.js';

const TEST_DATABASE_URL =
  process.env.DATABASE_URL ??
  'postgresql://it_agents:it_agents_dev_2026@localhost:5432/it_agents';

describe('migrations', () => {
  let pool: pg.Pool;
  const testMigrationsDir = path.join(
    os.tmpdir(),
    'it-agents-test-migrations-' + process.pid,
  );

  beforeAll(() => {
    pool = new pg.Pool({ connectionString: TEST_DATABASE_URL });
  });

  afterAll(async () => {
    // Clean up test migrations table
    const client = await pool.connect();
    try {
      await client.query('DROP TABLE IF EXISTS _test_migrations');
    } finally {
      client.release();
    }
    await pool.end();

    // Clean up temp dir
    if (fs.existsSync(testMigrationsDir)) {
      fs.rmSync(testMigrationsDir, { recursive: true });
    }
  });

  beforeEach(() => {
    // Reset migrations dir
    if (fs.existsSync(testMigrationsDir)) {
      fs.rmSync(testMigrationsDir, { recursive: true });
    }
    fs.mkdirSync(testMigrationsDir, { recursive: true });
  });

  it('should apply migrations in numeric order and register them', async () => {
    // Create test migration files
    fs.writeFileSync(
      path.join(testMigrationsDir, '002_second.sql'),
      "SELECT 'second';",
    );
    fs.writeFileSync(
      path.join(testMigrationsDir, '001_first.sql'),
      "SELECT 'first';",
    );

    const applied = await runMigrations(pool, {
      migrationsDir: testMigrationsDir,
      migrationsTable: '_test_migrations',
    });

    expect(applied).toEqual(['001_first.sql', '002_second.sql']);

    // Verify they are registered in the migrations table
    const client = await pool.connect();
    try {
      const res = await client.query(
        'SELECT name FROM _test_migrations ORDER BY name',
      );
      expect(res.rows.map((r) => r.name)).toEqual([
        '001_first.sql',
        '002_second.sql',
      ]);
    } finally {
      client.release();
    }
  });

  it('should not re-apply already applied migrations', async () => {
    // Create migration files
    fs.writeFileSync(
      path.join(testMigrationsDir, '001_first.sql'),
      "SELECT 'first';",
    );
    fs.writeFileSync(
      path.join(testMigrationsDir, '002_second.sql'),
      "SELECT 'second';",
    );

    // Run first time
    await runMigrations(pool, {
      migrationsDir: testMigrationsDir,
      migrationsTable: '_test_migrations',
    });

    // Add a third migration
    fs.writeFileSync(
      path.join(testMigrationsDir, '003_third.sql'),
      "SELECT 'third';",
    );

    // Run second time - should only apply the new one
    const applied = await runMigrations(pool, {
      migrationsDir: testMigrationsDir,
      migrationsTable: '_test_migrations',
    });

    expect(applied).toEqual(['003_third.sql']);
  });

  it('should return empty array when no pending migrations', async () => {
    // Empty dir - no migrations
    const applied = await runMigrations(pool, {
      migrationsDir: testMigrationsDir,
      migrationsTable: '_test_migrations',
    });

    expect(applied).toEqual([]);
  });
});
