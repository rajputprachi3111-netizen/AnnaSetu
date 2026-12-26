import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Pool } from 'pg';
import { buildPgPoolConfig, formatPgTarget } from './config.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(__dirname, '../../sql/migrations');

export async function runMigrations(pool: Pool): Promise<string[]> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id SERIAL PRIMARY KEY,
      filename TEXT UNIQUE NOT NULL,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  const { rows } = await pool.query<{ filename: string }>(
    'SELECT filename FROM schema_migrations ORDER BY filename ASC'
  );
  const applied = new Set(rows.map((r) => r.filename));

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const executed: string[] = [];

  for (const filename of files) {
    if (applied.has(filename)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, filename), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [filename]);
      await client.query('COMMIT');
      executed.push(filename);
    } catch (err) {
      await client.query('ROLLBACK');
      throw new Error(
        `Migration "${filename}" failed: ${err instanceof Error ? err.message : String(err)}`
      );
    } finally {
      client.release();
    }
  }

  return executed;
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  const config = buildPgPoolConfig();
  const pool = new Pool(config);
  pool.on('error', (err) => {
    console.error('Unexpected PostgreSQL pool error:', err.message);
  });

  try {
    console.log(`Connecting to PostgreSQL at ${formatPgTarget(config)}...`);
    await pool.query('SELECT 1');
    const executed = await runMigrations(pool);
    if (executed.length === 0) {
      console.log('No pending migrations. Database schema is up to date.');
    } else {
      console.log(`Applied ${executed.length} migration(s): ${executed.join(', ')}`);
    }
  } catch (err) {
    console.error(
      `PostgreSQL migration failed (${formatPgTarget(config)}):`,
      err instanceof Error ? err.message : String(err)
    );
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
