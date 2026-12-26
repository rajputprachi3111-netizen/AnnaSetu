import { buildPgPoolConfig } from './config.js';
import { PgStore } from './pgStore.js';
import type { Store } from './store.js';

export function createStore(): Store {
  return new PgStore(buildPgPoolConfig());
}

export type { Store } from './store.js';
