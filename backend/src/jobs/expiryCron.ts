import cron from 'node-cron';
import type { Store } from '../db/store.js';

export function startExpiryCron(store: Store) {
  const task = cron.schedule('*/30 * * * * *', async () => {
    try {
      await store.expireOverdueListings();
    } catch (err) {
      console.error('Expiry cron failed:', err);
    }
  });
  return task;
}
