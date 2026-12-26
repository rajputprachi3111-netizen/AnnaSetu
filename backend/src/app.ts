import http from 'node:http';
import cors from 'cors';
import express from 'express';
import type { Store } from './db/store.js';
import { startExpiryCron } from './jobs/expiryCron.js';
import { createAuthRouter } from './routes/auth.js';
import { createImpactRouter } from './routes/impact.js';
import { createListingsRouter } from './routes/listings.js';
import { createOrganizationsRouter } from './routes/organizations.js';
import { createPickupsRouter } from './routes/pickups.js';
import { createSavedRouter } from './routes/saved.js';
import { createVolunteersRouter } from './routes/volunteers.js';
import { setupSocket } from './socket.js';

export async function createApp(store: Store, options?: { enableCron?: boolean }) {
  await store.init();

  const app = express();
  const httpServer = http.createServer(app);
  const hub = setupSocket(httpServer, store);

  const corsOrigin = process.env.CORS_ORIGIN?.trim();
  app.use(
    cors(
      corsOrigin
        ? { origin: corsOrigin.split(',').map((s) => s.trim()), credentials: true }
        : { origin: true, credentials: true }
    )
  );
  app.use(express.json());
  app.get('/', (_req, res) => {
    res.json({ status: 'ok', service: 'AnnaSetu API' });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'food-donation-connect' });
  });

  app.use('/api', createAuthRouter(store));
  app.use('/api', createOrganizationsRouter(store));
  app.use('/api', createListingsRouter(store, hub));
  app.use('/api', createPickupsRouter(store, hub));
  app.use('/api', createVolunteersRouter(store));
  app.use('/api', createSavedRouter(store));
  app.use('/api', createImpactRouter(store));

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found' });
  });

  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled API error:', err.message);
    res.status(500).json({ error: 'Internal server error' });
  });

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
