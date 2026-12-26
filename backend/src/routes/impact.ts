import { Router } from 'express';
import type { PgStore } from '../db/pgStore.js';
import type { Store } from '../db/store.js';
import { createAuthMiddleware } from '../middleware/auth.js';

export function createImpactRouter(store: Store) {
  const router = Router();
  const requireAuth = createAuthMiddleware(store);

  router.get('/impact/summary', requireAuth, async (req, res) => {
    try {
      const summary = await store.getImpactSummary(req.user!.id, req.user!.active_role);
      res.json({ summary });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  router.get('/impact/dashboard', requireAuth, async (_req, res) => {
    try {
      const pgStore = store as PgStore;
      const stats = await pgStore.getDashboardStats();
      res.json({ stats });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  return router;
}
