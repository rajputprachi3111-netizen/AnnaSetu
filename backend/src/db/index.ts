import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PgStore } from './pgStore.js';
import { SqliteStore } from './sqliteStore.js';
import type { Store } from './store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createStore(options?: { sqlitePath?: string }): Store {
  const dbUrl = process.env.DATABASE_URL?.trim();
  if (dbUrl && !options?.sqlitePath) {
    return new PgStore(dbUrl);
  }
  const sqliteFile = options?.sqlitePath ?? path.resolve(__dirname, '../../data/fdc.sqlite');
  return new SqliteStore(sqliteFile);
}

export type { Store } from './store.js';
