import http from 'node:http';
import cors from 'cors';
import express from 'express';
import type { Store } from './db/store.js';
import { startExpiryCron } from './jobs/expiryCron.js';
import { createAuthRouter } from './routes/auth.js';
import { createImpactRouter } from './routes/impact.js';
import { createListingsRouter } from './routes/listings.js';
import { createPickupsRouter } from './routes/pickups.js';
import { createSavedRouter } from './routes/saved.js';
import { createVolunteersRouter } from './routes/volunteers.js';
import { setupSocket } from './socket.js';

export async function createApp(store: Store, options?: { enableCron?: boolean }) {
  await store.init();
  await store.seed();

  const app = express();
  const httpServer = http.createServer(app);
  const hub = setupSocket(httpServer, store);

  app.use(cors());
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'food-donation-connect' });
  });

  app.use('/api', createAuthRouter(store));
  app.use('/api', createListingsRouter(store, hub));
  app.use('/api', createPickupsRouter(store, hub));
  app.use('/api', createVolunteersRouter(store));
  app.use('/api', createSavedRouter(store));
  app.use('/api', createImpactRouter(store));

  const cronTask = options?.enableCron !== false ? startExpiryCron(store) : null;

  return {
    app,
    httpServer,
    hub,
    async shutdown() {
      cronTask?.stop();
      hub.stopSimulations();
      await new Promise<void>((resolve) => httpServer.close(() => resolve()));
      await store.close();
    },
  };
}
