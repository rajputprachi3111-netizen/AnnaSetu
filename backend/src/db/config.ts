import type { PoolConfig } from 'pg';

if (process.env.DATABASE_URL) {
  return {
    connectionString: process.env.DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  };
}

export function buildPgPoolConfig(): PoolConfig {
  const host = process.env.DB_HOST?.trim() || 'localhost';
  const port = Number(process.env.DB_PORT || 5432);
  const database = process.env.DB_NAME?.trim() || 'foodconserve_db';
  const user = process.env.DB_USER?.trim() || 'postgres';
  const password = process.env.DB_PASSWORD ?? '';

  if (!Number.isInteger(port) || port <= 0 || port > 65535) {
    throw new Error(`Invalid DB_PORT value: ${process.env.DB_PORT}`);
  }

  return {
    host,
    port,
    database,
    user,
    password,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
  };
}

export function formatPgTarget(config: PoolConfig): string {
  return `${config.user ?? 'postgres'}@${config.host ?? 'localhost'}:${config.port ?? 5432}/${config.database ?? 'foodconserve_db'}`;
}
